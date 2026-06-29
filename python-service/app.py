# app.py — DocForge Python Processing Service (FastAPI)
# Runs on port 8000

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pipeline import run_pipeline
import uvicorn
import logging

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
logger = logging.getLogger("docforge")

app = FastAPI(
    title="DocForge Processing Service",
    version="2.1.0",
    description="Hybrid document forgery detection pipeline"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProcessRequest(BaseModel):
    file_id:   str
    file_path: str
    extension: str


@app.get("/health")
async def health():
    return {"status": "ok", "service": "docforge-python"}


@app.post("/process")
async def process_document(req: ProcessRequest):
    """
    Main pipeline endpoint. Receives file metadata from Node backend,
    runs the full hybrid analysis, and returns structured results.
    """
    logger.info(f"Processing: {req.file_id} ({req.extension})")

    try:
        result = run_pipeline(
            file_id=req.file_id,
            file_path=req.file_path,
            extension=req.extension
        )
        logger.info(f"Done: {req.file_id} → {result['risk_level']} ({result['scores']['final']:.2f})")
        return result

    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        logger.error(f"Pipeline error for {req.file_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Pipeline failed: {str(e)}")


if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)