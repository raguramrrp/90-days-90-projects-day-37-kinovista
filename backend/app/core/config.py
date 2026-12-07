from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[3]  # project root
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "KinoVista 3D"
    APP_ENV: str = "development"
    DEBUG: bool = True
    HOST: str = "127.0.0.1"
    PORT: int = 8000

    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'data' / 'kinovista.db').as_posix()}"

    SECRET_KEY: str = "kinovista-dev-jwt-secret-change-in-production-37"
    QR_SIGNING_SECRET: str = "kinovista-dev-qr-hmac-secret-change-in-production-37"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000"

    SEAT_LOCK_TTL_SECONDS: int = 300
    MAX_LOCK_RENEWALS: int = 1
    CONVENIENCE_FEE_RATE: float = 0.06
    TAX_GST_RATE: float = 0.18

    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    UPLOAD_DIR: str = str(BASE_DIR / "data" / "uploads")
    EXPORT_DIR: str = str(BASE_DIR / "data" / "exports")
    TICKET_DIR: str = str(BASE_DIR / "data" / "tickets")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def razorpay_configured(self) -> bool:
        return bool(self.RAZORPAY_KEY_ID.strip() and self.RAZORPAY_KEY_SECRET.strip())

    @property
    def resolved_database_url(self) -> str:
        url = self.DATABASE_URL
        if url.startswith("sqlite:///../"):
            rel = url.replace("sqlite:///../", "")
            abs_path = (BASE_DIR / rel).resolve()
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{abs_path.as_posix()}"
        return url


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    Path(s.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    Path(s.EXPORT_DIR).mkdir(parents=True, exist_ok=True)
    Path(s.TICKET_DIR).mkdir(parents=True, exist_ok=True)
    return s
