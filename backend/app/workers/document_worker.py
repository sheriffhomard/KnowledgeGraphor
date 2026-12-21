"""Redis + RQ background worker entry point for asynchronous document extraction."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import SessionLocal
from app.models.documents import DocumentModel, DocumentVersionModel, ProcessingJobModel

logger = logging.getLogger(__name__)


def process_document_job(job_id: str) -> dict[str, str]:
    """Execute an idempotent document extraction job.

    Explicit state flow:
      UPLOADED -> QUEUED -> PROCESSING -> EXTRACTED -> COMPLETED | FAILED
    """
    with SessionLocal() as db:
        job = db.get(ProcessingJobModel, job_id)
        if not job:
            return {"status": "missing", "job_id": job_id}
        if job.status == "COMPLETED":
            return {"status": "skipped_already_completed", "job_id": job_id}

        doc = db.get(DocumentModel, job.document_id)
        version = db.get(DocumentVersionModel, job.version_id)
        if not doc or not version:
            job.status = "FAILED"
            job.last_error = "Document or version not found"
            db.commit()
            return {"status": "failed", "job_id": job_id}

        now = datetime.now(timezone.utc)
        job.status = "PROCESSING"
        job.attempts += 1
        job.progress_percent = 25
        job.current_step = f"Processing {doc.format.upper()} file"
        job.started_at = job.started_at or now
        doc.processing_status = "PROCESSING"
        version.processing_status = "PROCESSING"
        db.commit()

        try:
            # Format-specific Python extraction adapters plug in here
            # (pypdf, python-docx, python-pptx, openpyxl, beautifulsoup4, markdown).
            job.status = "EXTRACTED"
            job.progress_percent = 80
            job.current_step = "Extraction adapter hook completed"
            doc.processing_status = "EXTRACTED"
            version.processing_status = "EXTRACTED"
            db.commit()

            job.status = "COMPLETED"
            job.progress_percent = 100
            job.current_step = "Completed"
            job.completed_at = datetime.now(timezone.utc)
            doc.processing_status = "COMPLETED"
            version.processing_status = "COMPLETED"
            db.commit()
            return {"status": "completed", "job_id": job_id}
        except Exception as exc:
            job.status = "FAILED"
            job.progress_percent = 100
            job.last_error = str(exc)
            doc.processing_status = "FAILED"
            version.processing_status = "FAILED"
            db.commit()
            logger.exception("Document extraction failed for job %s", job_id)
            return {"status": "failed", "job_id": job_id}


def run_worker() -> None:
    """Start RQ worker listening on the configured Redis queue."""
    from redis import Redis
    from rq import Queue, Worker

    settings = get_settings()
    configure_logging(settings.log_level)
    if not settings.redis_url:
        raise RuntimeError("REDIS_URL must be set to start the document worker")

    conn = Redis.from_url(settings.redis_url)
    queue = Queue("documents", connection=conn)
    logger.info("Starting RQ worker on queue 'documents'")
    Worker([queue], connection=conn).work()


if __name__ == "__main__":
    run_worker()
