import base64
import hmac
import os
from typing import List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from app.classifiers import CivicAiEngine, compute_image_diagnostics, cosine_similarity

app = FastAPI(title="Namma City Open-Source AI/ML Service", version="1.0.0")
engine = CivicAiEngine()


def verify_internal_token(x_internal_token: Optional[str] = Header(default=None)) -> None:
    expected = os.getenv("AI_INTERNAL_TOKEN", "")
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="AI_INTERNAL_TOKEN is not configured on the AI service.",
        )
    if not x_internal_token or not hmac.compare_digest(x_internal_token, expected):
        raise HTTPException(status_code=401, detail="Invalid internal service token.")


class AnalyzeRequest(BaseModel):
    title: str = Field(default="", max_length=180)
    description: str = Field(default="", max_length=4000)
    image_base64: Optional[str] = Field(default=None, max_length=10_000_000)


class EmbedRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


class SimilarityRequest(BaseModel):
    embedding_a: List[float]
    embedding_b: List[float]


class PhashRequest(BaseModel):
    image_base64: str = Field(max_length=10_000_000)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "mode": engine.mode,
        "models_loaded": engine.models_loaded,
        "enable_transformers": engine.enable_transformers,
    }


@app.post("/analyze", dependencies=[Depends(verify_internal_token)])
def analyze(payload: AnalyzeRequest):
    if payload.image_base64:
        try:
            base64.b64decode(payload.image_base64, validate=True)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid base64 image payload.")
    return engine.analyze(payload.title, payload.description, payload.image_base64)


@app.post("/embed", dependencies=[Depends(verify_internal_token)])
def embed(payload: EmbedRequest):
    vec = engine.embed_text(payload.text)
    return {"embedding": vec, "mode": engine.mode}


@app.post("/phash", dependencies=[Depends(verify_internal_token)])
def phash(payload: PhashRequest):
    try:
        raw = base64.b64decode(payload.image_base64, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 image payload.")
    is_blurry, phash_hex, blur_score = compute_image_diagnostics(raw)
    return {"perceptual_hash": phash_hex, "is_blurry": is_blurry, "blur_score": blur_score}


@app.post("/similarity", dependencies=[Depends(verify_internal_token)])
def similarity(payload: SimilarityRequest):
    return {"cosine_similarity": round(cosine_similarity(payload.embedding_a, payload.embedding_b), 4)}
