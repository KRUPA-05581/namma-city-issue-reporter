import base64
import io
import math
import os
import re
from typing import Dict, List, Optional, Tuple

# Category metadata aligned with Namma City frontend & database (IDs 1..10)
CATEGORY_PROMPTS: Dict[int, Tuple[str, str]] = {
    1: ("Potholes and damaged roads", "a street photo of a deep pothole, cracked asphalt, or damaged road surface"),
    2: ("Garbage overflow and waste management", "a street photo of overflowing garbage bins, trash pile, or municipal waste"),
    3: ("Water leakage and drainage problems", "a street photo of leaking water pipe, flooded road, sewage overflow, or blocked drain"),
    4: ("Streetlight failures", "a photo of a broken streetlight, dark road at night, or damaged electric lamp pole"),
    5: ("Traffic and parking problems", "a street photo of traffic jam, illegal parking, or vehicles blocking a road"),
    6: ("Broken footpaths", "a street photo of broken sidewalk slabs, damaged footpath, or uneven pedestrian walkway"),
    7: ("Public sanitation issues", "a photo of dirty public toilet, unsanitary area, or public hygiene failure"),
    8: ("Water supply problems", "a photo of dry water tap, empty water tanker queue, or broken municipal water valve"),
    9: ("Illegal dumping", "a street photo of illegally dumped construction rubble, concrete debris, or dumped furniture"),
    10: ("Other civic issues", "a photo of a public city maintenance or municipal civic infrastructure issue"),
}

SPAM_PROMPTS = [
    "a selfie portrait of a person smiling at the camera",
    "a screenshot of a phone chat, website, or meme text",
    "a photo of indoor food, bedroom, or personal desk item",
    "a completely blank, solid black, or solid white image",
]

# Multilingual fallback keyword hints (English + Kannada + Kanglish)
KEYWORD_HINTS: List[Tuple[int, str]] = [
    (1, r"pothole|crater|road damage|asphalt|manhole|grating|ಗುಂಡಿ|ರಸ್ತೆ|gundi|raste"),
    (2, r"garbage|trash|waste|bin|plastic|dustbin|ಕಸ|ತ್ಯಾಜ್ಯ|kasa|kassa"),
    (3, r"water leak|pipe leak|drain|sewage|flood|gutter|ಸೋರಿಕೆ|ಒಳಚರಂಡಿ|neeru leak|charandi"),
    (4, r"streetlight|street light|lamp|dark|bulb|pole|ಬೀದಿ ದೀಪ|ದೀಪ|ಕತ್ತಲೆ|deepa|kattale"),
    (5, r"traffic|parking|jam|signal|bus stop|vehicle|ಸಂಚಾರ|ಪಾರ್ಕಿಂಗ್|ಟ್ರಾಫಿಕ್"),
    (6, r"footpath|walkway|pavement|sidewalk|slab|kerb|ಪಾದಚಾರಿ|ಫುಟ್.?ಪಾತ್"),
    (7, r"sanitation|toilet|urinal|hygiene|smell|stench|ನೈರ್ಮಲ್ಯ|ಶೌಚಾಲಯ"),
    (8, r"no water|water supply|drinking water|tanker|zero water|ಕುಡಿಯುವ ನೀರು|ನೀರು ಇಲ್ಲ|neeru illa"),
    (9, r"illegal dump|debris|rubble|construction waste|ಅಕ್ರಮ|ಕಟ್ಟಡ ತ್ಯಾಜ್ಯ"),
]

# Lightweight Unicode-safe spam text check (never penalizes Kannada script!)
def check_text_spam(title: str, description: str) -> Tuple[bool, Optional[str]]:
    text = f"{title} {description}".strip()
    if len(text) < 8:
        return True, "Text is too short to describe a civic issue."
    # Repeated single character spam (e.g., "aaaaaaaaaa")
    if re.search(r"(.)\1{7,}", text):
        return True, "Text contains excessive repeated characters."
    letters = [ch for ch in text if ch.isalpha()]
    if len(letters) < 4:
        return True, "Text contains almost no meaningful words."
    return False, None


def compute_image_diagnostics(image_bytes: bytes) -> Tuple[bool, Optional[str], Optional[float]]:
    """
    Uses Pillow + optional OpenCV (Apache 2.0) + ImageHash (BSD-2-Clause)
    to compute perceptual hash (pHash) and Laplacian blur variance.
    """
    is_blurry = False
    phash_hex: Optional[str] = None
    blur_score: Optional[float] = None

    try:
        from PIL import Image

        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")

        try:
            import imagehash

            phash_hex = str(imagehash.phash(img))
        except ImportError:
            phash_hex = None

        try:
            import cv2
            import numpy as np

            gray = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2GRAY)
            blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
            is_blurry = blur_score < 35.0
        except ImportError:
            # Pure-NumPy gradient variance fallback when OpenCV isn't installed
            try:
                import numpy as np

                gray = np.asarray(img.convert("L"), dtype=np.float32)
                if gray.shape[0] > 4 and gray.shape[1] > 4:
                    lap = (
                        -4 * gray[1:-1, 1:-1]
                        + gray[:-2, 1:-1]
                        + gray[2:, 1:-1]
                        + gray[1:-1, :-2]
                        + gray[1:-1, 2:]
                    )
                    blur_score = float(lap.var())
                    is_blurry = blur_score < 35.0
            except ImportError:
                pass
    except Exception:
        return False, None, None

    return is_blurry, phash_hex, blur_score


class CivicAiEngine:
    """
    Lazy-loading engine for:
    - google/siglip2-base-patch16-224 (Apache 2.0) image classification & spam check
    - intfloat/multilingual-e5-small (MIT) English/Kannada text embeddings
    Runs in honest `lightweight` mode if ENABLE_TRANSFORMERS != 'true' or packages are absent.
    """

    def __init__(self) -> None:
        self.enable_transformers = os.getenv("ENABLE_TRANSFORMERS", "false").lower() == "true"
        self.siglip_model_name = os.getenv("SIGLIP_MODEL", "google/siglip2-base-patch16-224")
        self.e5_model_name = os.getenv("E5_MODEL", "intfloat/multilingual-e5-small")

        self._siglip_model = None
        self._siglip_processor = None
        self._e5_model = None
        self._e5_category_vectors: Optional[Dict[int, List[float]]] = None
        self._models_loaded: List[str] = []
        self._initialized = False

    def _lazy_init(self) -> None:
        if self._initialized or not self.enable_transformers:
            self._initialized = True
            return
        self._initialized = True

        try:
            from transformers import AutoModel, AutoProcessor

            self._siglip_processor = AutoProcessor.from_pretrained(self.siglip_model_name)
            self._siglip_model = AutoModel.from_pretrained(self.siglip_model_name)
            self._siglip_model.eval()
            self._models_loaded.append(self.siglip_model_name)
        except Exception as exc:
            print(f"[AI] SigLIP 2 not loaded ({exc}); continuing without image transformer.")

        try:
            from sentence_transformers import SentenceTransformer

            self._e5_model = SentenceTransformer(self.e5_model_name)
            labels = [f"passage: {CATEGORY_PROMPTS[cid][0]}. {CATEGORY_PROMPTS[cid][1]}" for cid in sorted(CATEGORY_PROMPTS)]
            vecs = self._e5_model.encode(labels, normalize_embeddings=True)
            self._e5_category_vectors = {
                cid: vecs[idx].tolist() for idx, cid in enumerate(sorted(CATEGORY_PROMPTS))
            }
            self._models_loaded.append(self.e5_model_name)
        except Exception as exc:
            print(f"[AI] multilingual-e5-small not loaded ({exc}); continuing without text embeddings.")

    @property
    def models_loaded(self) -> List[str]:
        self._lazy_init()
        return list(self._models_loaded)

    @property
    def mode(self) -> str:
        return "ml" if self.models_loaded else "lightweight"

    def embed_text(self, text: str) -> Optional[List[float]]:
        self._lazy_init()
        if self._e5_model is None or not text.strip():
            return None
        vec = self._e5_model.encode([f"query: {text.strip()}"], normalize_embeddings=True)[0]
        return [float(x) for x in vec.tolist()]

    def classify_image_siglip(
        self, image_bytes: bytes
    ) -> Tuple[Optional[int], Optional[float], Dict[str, float], bool, Optional[str]]:
        self._lazy_init()
        if self._siglip_model is None or self._siglip_processor is None:
            return None, None, {}, False, None

        import torch
        from PIL import Image

        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        cat_ids = sorted(CATEGORY_PROMPTS.keys())
        all_labels = [CATEGORY_PROMPTS[cid][1] for cid in cat_ids] + SPAM_PROMPTS

        inputs = self._siglip_processor(text=all_labels, images=img, padding="max_length", return_tensors="pt")
        with torch.no_grad():
            outputs = self._siglip_model(**inputs)
            logits = outputs.logits_per_image[0]
            probs = torch.sigmoid(logits).cpu().tolist()

        cat_probs = probs[: len(cat_ids)]
        spam_probs = probs[len(cat_ids) :]

        best_cat_idx = max(range(len(cat_probs)), key=lambda i: cat_probs[i])
        best_cat_id = cat_ids[best_cat_idx]
        best_cat_score = float(cat_probs[best_cat_idx])
        max_spam_score = float(max(spam_probs)) if spam_probs else 0.0

        is_spam = max_spam_score > 0.65 and max_spam_score > best_cat_score
        spam_reason = (
            "Uploaded image does not look like a public civic issue (possible selfie, screenshot, or unrelated object)."
            if is_spam
            else None
        )

        scores = {CATEGORY_PROMPTS[cat_ids[i]][0]: round(float(cat_probs[i]), 3) for i in range(len(cat_ids))}
        return best_cat_id, round(best_cat_score, 3), scores, is_spam, spam_reason

    def classify_text_e5(self, text: str) -> Tuple[Optional[int], Optional[float], Optional[List[float]]]:
        self._lazy_init()
        if self._e5_model is None or self._e5_category_vectors is None or not text.strip():
            return None, None, None

        vec = self.embed_text(text)
        if vec is None:
            return None, None, None

        best_cid = None
        best_sim = -1.0
        for cid, proto in self._e5_category_vectors.items():
            sim = sum(a * b for a, b in zip(vec, proto))
            if sim > best_sim:
                best_sim = sim
                best_cid = cid

        # Map cosine similarity loosely into 0..1 confidence band (honest conservative scaling)
        scaled_conf = max(0.0, min(1.0, (best_sim - 0.55) / 0.35)) if best_sim > 0.55 else 0.0
        return best_cid, round(scaled_conf, 3), vec

    def analyze(self, title: str, description: str, image_base64: Optional[str]) -> Dict[str, object]:
        self._lazy_init()
        text = f"{title} {description}".strip()
        text_spam, text_spam_reason = check_text_spam(title, description) if text else (False, None)

        is_blurry = False
        phash_hex: Optional[str] = None
        img_cat_id: Optional[int] = None
        img_conf: Optional[float] = None
        img_scores: Dict[str, float] = {}
        img_spam = False
        img_spam_reason: Optional[str] = None

        if image_base64:
            raw_bytes = base64.b64decode(image_base64)
            is_blurry, phash_hex, _ = compute_image_diagnostics(raw_bytes)
            img_cat_id, img_conf, img_scores, img_spam, img_spam_reason = self.classify_image_siglip(raw_bytes)

        txt_cat_id, txt_conf, txt_embedding = self.classify_text_e5(text)

        # Fuse ML results when available
        suggested_id: Optional[int] = None
        confidence: Optional[float] = None
        mode = "lightweight"
        model_name = "keyword-rules-fallback"
        note = "ML transformer weights not enabled (set ENABLE_TRANSFORMERS=true to activate SigLIP 2 & multilingual-e5-small). Showing honest rule-based hint."

        if img_cat_id is not None and img_conf is not None and txt_cat_id is not None and txt_conf is not None:
            mode = "ml"
            model_name = f"{self.siglip_model_name}+{self.e5_model_name}"
            if img_cat_id == txt_cat_id:
                suggested_id = img_cat_id
                confidence = round(min(0.99, (img_conf + txt_conf) / 2 + 0.08), 3)
            elif img_conf >= txt_conf:
                suggested_id = img_cat_id
                confidence = img_conf
            else:
                suggested_id = txt_cat_id
                confidence = txt_conf
            note = "Predicted locally by open-source SigLIP 2 and multilingual-e5-small."
        elif img_cat_id is not None and img_conf is not None:
            mode = "ml"
            model_name = self.siglip_model_name
            suggested_id = img_cat_id
            confidence = img_conf
            note = "Predicted locally by open-source SigLIP 2."
        elif txt_cat_id is not None and txt_conf is not None:
            mode = "ml"
            model_name = self.e5_model_name
            suggested_id = txt_cat_id
            confidence = txt_conf
            note = "Predicted locally by open-source multilingual-e5-small."
        else:
            # Honest rule-based fallback — NEVER invents fake high ML confidence!
            for cid, pattern in KEYWORD_HINTS:
                if re.search(pattern, text, re.IGNORECASE):
                    suggested_id = cid
                    confidence = None  # Explicitly no ML confidence percentage
                    break

        label = CATEGORY_PROMPTS[suggested_id][0] if suggested_id in CATEGORY_PROMPTS else None
        is_likely_spam = bool(text_spam or img_spam)
        spam_reason = img_spam_reason or text_spam_reason

        return {
            "mode": mode,
            "model_name": model_name,
            "model_version": "1.0",
            "suggested_category_id": suggested_id,
            "predicted_label": label,
            "confidence": confidence,
            "is_likely_spam": is_likely_spam,
            "spam_reason": spam_reason,
            "is_blurry": is_blurry,
            "perceptual_hash": phash_hex,
            "text_embedding": txt_embedding,
            "raw_scores": img_scores,
            "note": note,
        }


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)
