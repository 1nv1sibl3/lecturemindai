"""Object storage for audio chunks (MinIO or any S3-compatible service).

Keys are ``sessions/<session id>/chunks/<index>.webm``. boto3 is optional on
serverless runtimes where local MinIO/S3 is not used.
"""

import logging

from core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

try:
    import boto3
    from botocore.config import Config
    from botocore.exceptions import ClientError
except ImportError:  # pragma: no cover - lightweight serverless builds omit boto3
    boto3 = None
    Config = None
    ClientError = Exception


class S3Client:
    """Thin wrapper around a boto3 client bound to the configured bucket."""

    def __init__(self):
        """Create the client from the ``s3_*`` settings when boto3 is available."""
        self.bucket = settings.s3_bucket
        if boto3 is None:
            self.client = None
            return
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
            config=Config(signature_version="s3v4"),
        )

    def _require_client(self):
        if self.client is None:
            raise RuntimeError("S3 object storage is unavailable (boto3 not installed).")
        return self.client

    def upload_chunk(self, session_id: str, chunk_index: int, data: bytes) -> str:
        """Store one chunk and return its object key."""
        key = f"sessions/{session_id}/chunks/{chunk_index}.webm"
        self._require_client().put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType="audio/webm",
        )
        logger.info(f"Uploaded chunk to s3://{self.bucket}/{key}")
        return key

    def download_chunk(self, key: str) -> bytes:
        """Read a whole object into memory."""
        response = self._require_client().get_object(Bucket=self.bucket, Key=key)
        return response["Body"].read()

    def delete_object(self, bucket: str, key: str) -> bool:
        """Delete an object; an already-missing object counts as success."""
        if self.client is None:
            return False
        try:
            self.client.delete_object(Bucket=bucket, Key=key)
            logger.info(f"Deleted s3://{bucket}/{key}")
            return True
        except ClientError as e:
            error_code = e.response.get("Error", {}).get("Code", "")
            if error_code == "NoSuchKey":
                logger.warning(f"Object already deleted: s3://{bucket}/{key}")
                return True
            logger.error(f"Error deleting s3://{bucket}/{key}: {e}")
            return False

    def stream_chunk(self, key: str):
        """Return a streaming body for an object (for HTTP pass-through)."""
        try:
            response = self._require_client().get_object(Bucket=self.bucket, Key=key)
            return response["Body"]
        except ClientError as e:
            logger.error(f"Error streaming s3://{self.bucket}/{key}: {e}")
            raise


s3_client = S3Client()
