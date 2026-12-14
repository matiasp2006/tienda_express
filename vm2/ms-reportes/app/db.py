"""Conexión a la base de datos db_reportes (SQLAlchemy 2)."""
import logging
import time

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL, DB_REINTENTOS

log = logging.getLogger(__name__)


def _normalizar_url(url: str) -> str:
    # "postgresql://..." -> driver psycopg 3
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


_url = _normalizar_url(DATABASE_URL)
_connect_args = {"check_same_thread": False} if _url.startswith("sqlite") else {}

engine = create_engine(_url, pool_pre_ping=True, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """Dependencia de FastAPI: una sesión por solicitud."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Espera a que la BD responda y crea las tablas si no existen."""
    from . import models  # noqa: F401  (registra los modelos en Base)

    for intento in range(1, DB_REINTENTOS + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            Base.metadata.create_all(engine)
            log.info("Base de datos lista")
            return
        except Exception as exc:  # BD todavía no disponible
            log.warning("BD no disponible (intento %s/%s): %s", intento, DB_REINTENTOS, exc)
            time.sleep(2)
    raise RuntimeError("No se pudo conectar a la base de datos")
