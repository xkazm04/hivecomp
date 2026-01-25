# Character Consistency Architecture

## Overview

The Character Consistency system enables consistent identity generation across multiple image generations using IP-Adapter-FaceID technology. This document describes the end-to-end solution flow and identifies upgrade paths for premium results.

---

## Current Architecture (v1.0)

### System Components

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         CHARACTER CONSISTENCY FLOW                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────┐                │
│  │   DEVELOPER  │     │  COORDINATOR │     │   EXTRACTION │                │
│  │   (API/UI)   │     │   (FastAPI)  │     │   SERVICE    │                │
│  └──────┬───────┘     └──────┬───────┘     └──────┬───────┘                │
│         │                    │                    │                         │
│    1. Upload                 │                    │                         │
│    Reference ────────────────►                    │                         │
│    Images                    │                    │                         │
│         │              2. Store &                 │                         │
│         │              Queue ────────────────────►│                         │
│         │                    │                    │                         │
│         │                    │              3. Extract                      │
│         │                    │              Face Embedding                  │
│         │                    │              (InsightFace)                   │
│         │                    │                    │                         │
│         │                    │              4. Extract                      │
│         │                    │              Style Embedding                 │
│         │                    │              (CLIP ViT-L/14)                 │
│         │                    │                    │                         │
│         │                    │◄───────────────────│                         │
│         │              5. Store DNA              │                         │
│         │              (PostgreSQL)              │                         │
│         │                    │                    │                         │
│    6. Get DNA ───────────────►                    │                         │
│         │◄───────────────────│                    │                         │
│         │                    │                    │                         │
│  ┌──────▼───────┐     ┌──────▼───────┐                                     │
│  │   DEVELOPER  │     │    WORKER    │                                     │
│  │   SDK/App    │     │  (Tauri App) │                                     │
│  └──────┬───────┘     └──────┬───────┘                                     │
│         │                    │                                              │
│    7. Submit Job             │                                              │
│    + Character DNA ─────────►│                                              │
│         │                    │                                              │
│         │              8. Decode DNA                                        │
│         │              9. Save to Temp                                      │
│         │              10. Run Inference                                    │
│         │                  + IP-Adapter                                     │
│         │                    │                                              │
│         │◄───────────────────│                                              │
│    11. Receive               │                                              │
│    Consistent                │                                              │
│    Image                     │                                              │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Data Flow

#### 1. Character Creation (Developer → Coordinator)
```
POST /v1/characters
{
  "name": "Alice",
  "description": "Main protagonist",
  "reference_images": ["base64...", "base64..."]  // 1-5 images
}
```

#### 2. Extraction Processing (Coordinator → Extraction Service)
```
NATS: extraction.pending
{
  "character_id": "uuid",
  "reference_ids": ["ref1", "ref2"],
  "image_urls": ["s3://...", "s3://..."]
}
```

#### 3. DNA Storage (Extraction → Database)
```sql
UPDATE characters SET
  face_embedding = <512 floats binary>,
  style_embedding = <768 floats binary>,
  quality_score = 0.85,
  status = 'ready'
WHERE id = 'uuid';
```

#### 4. Job Submission with Character (Developer → Coordinator → Worker)
```json
// JobAssignmentData (v2)
{
  "job_id": "uuid",
  "model": "sd15",
  "prompt": "Alice walking in a park",
  "character_dna": {
    "character_id": "uuid",
    "version": "1.0",
    "face_embedding": "base64...",  // 512 * 4 = 2048 bytes
    "style_embedding": "base64..."   // 768 * 4 = 3072 bytes
  },
  "character_weight": 0.85
}
```

#### 5. Worker Inference
```bash
# sd.cpp command with IP-Adapter
./sd -m model.safetensors \
  -p "Alice walking in a park" \
  --ip-adapter-face /tmp/face_embedding.bin \
  --ip-adapter-weight 0.85 \
  -o output.png
```

---

### Key Components

| Component | Technology | Purpose |
|-----------|------------|---------|
| Character API | FastAPI | CRUD operations for characters |
| Extraction Service | Python + InsightFace + CLIP | Extract face/style embeddings |
| Message Queue | NATS | Async extraction processing |
| Storage | PostgreSQL (LargeBinary) | Store embeddings as binary blobs |
| Worker | Rust/Tauri | Decode DNA, run inference |
| Inference | sd.cpp + IP-Adapter | Generate consistent images |

### Embedding Specifications

| Type | Model | Dimensions | Size | Normalization |
|------|-------|------------|------|---------------|
| Face | InsightFace antelopev2 | 512 | 2048 bytes | L2 normalized |
| Style | CLIP ViT-L/14 | 768 | 3072 bytes | L2 normalized |

---

## Current Limitations

1. **Single-shot extraction** - Embeddings extracted once, no refinement
2. **Fixed weight** - Same IP-Adapter weight for all contexts
3. **No pose guidance** - Character pose not controlled
4. **No feedback loop** - Results don't improve embeddings
5. **Basic averaging** - Multi-reference images simply averaged

---

## Premium Upgrade Directions

### Direction 1: Iterative Embedding Refinement

**Concept**: Allow users to "train" the character by selecting good outputs and rejecting bad ones, creating a feedback loop that refines the embedding.

```
┌─────────────────────────────────────────────────────────────┐
│              ITERATIVE REFINEMENT FLOW                      │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   Initial         Generate        User          Refine      │
│   References ───► Images ────────► Feedback ───► Embedding  │
│       │               │               │             │       │
│       │               ▼               ▼             │       │
│       │         ┌─────────┐    ┌──────────┐        │       │
│       │         │ Output  │    │ Good: ✓  │        │       │
│       │         │ Gallery │───►│ Bad:  ✗  │────────┘       │
│       │         └─────────┘    └──────────┘                │
│       │                                                     │
│       └──────────────── LOOP ───────────────────────────────│
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Implementation**:
- Add "approve" / "reject" buttons to generated images
- Approved images get their embeddings extracted and blended with character DNA
- Use exponential moving average: `new_dna = 0.9 * old_dna + 0.1 * approved_embedding`
- Track generation count and refinement score per character

**API Changes**:
```python
POST /v1/characters/{id}/feedback
{
  "image_id": "uuid",
  "approved": true,
  "strength": 0.1  # How much to blend
}
```

**Expected Impact**: 30-50% improvement in consistency after 5-10 approved images

---

### Direction 2: Context-Aware Weight Adjustment

**Concept**: Dynamically adjust IP-Adapter weight based on prompt context and desired output.

```
┌─────────────────────────────────────────────────────────────┐
│            CONTEXT-AWARE WEIGHT SELECTION                   │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   Prompt Analysis          Weight Selection                 │
│   ┌─────────────┐         ┌─────────────────┐              │
│   │ "Close-up   │ ───────►│ Face: 0.95      │              │
│   │  portrait"  │         │ Style: 0.70     │              │
│   └─────────────┘         └─────────────────┘              │
│                                                             │
│   ┌─────────────┐         ┌─────────────────┐              │
│   │ "Action     │ ───────►│ Face: 0.60      │              │
│   │  scene"     │         │ Style: 0.85     │              │
│   └─────────────┘         └─────────────────┘              │
│                                                             │
│   ┌─────────────┐         ┌─────────────────┐              │
│   │ "Group      │ ───────►│ Face: 0.75      │              │
│   │  photo"     │         │ Style: 0.60     │              │
│   └─────────────┘         └─────────────────┘              │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Implementation**:
- Add LLM-based prompt analyzer to coordinator
- Create weight profiles for different scenarios:
  - `portrait`: High face weight (0.9-0.95), medium style
  - `action`: Medium face (0.6-0.7), high style for consistency
  - `artistic`: Low face (0.4-0.5), high style for creative freedom
- Allow manual override via API parameter

**API Changes**:
```python
POST /v1/jobs
{
  "prompt": "...",
  "character_id": "uuid",
  "weight_profile": "portrait",  # or "action", "artistic", "auto"
  "weight_override": {
    "face": 0.85,
    "style": 0.70
  }
}
```

**Expected Impact**: Better results across diverse prompts without manual tuning

---

### Direction 3: Multi-View Reference Enhancement

**Concept**: Intelligently combine multiple reference images with pose-aware weighting and automatic quality scoring.

```
┌─────────────────────────────────────────────────────────────┐
│           MULTI-VIEW ENHANCEMENT PIPELINE                   │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   Reference Images                                          │
│   ┌───┐ ┌───┐ ┌───┐ ┌───┐ ┌───┐                           │
│   │ F │ │3/4│ │ S │ │3/4│ │ F │  (F=Front, S=Side)        │
│   │ r │ │   │ │ i │ │   │ │ r │                           │
│   │ o │ │ L │ │ d │ │ R │ │ o │                           │
│   │ n │ │   │ │ e │ │   │ │ n │                           │
│   │ t │ │   │ │   │ │   │ │ t │                           │
│   └─┬─┘ └─┬─┘ └─┬─┘ └─┬─┘ └─┬─┘                           │
│     │     │     │     │     │                              │
│     ▼     ▼     ▼     ▼     ▼                              │
│   ┌─────────────────────────────┐                          │
│   │     POSE DETECTION          │                          │
│   │  (MediaPipe / OpenPose)     │                          │
│   └─────────────┬───────────────┘                          │
│                 │                                           │
│     ┌───────────┼───────────┐                              │
│     ▼           ▼           ▼                              │
│   ┌─────┐   ┌─────┐   ┌─────┐                              │
│   │Front│   │3/4  │   │Side │                              │
│   │Bank │   │Bank │   │Bank │                              │
│   └──┬──┘   └──┬──┘   └──┬──┘                              │
│      │         │         │                                  │
│      └─────────┼─────────┘                                  │
│                ▼                                            │
│   ┌─────────────────────────────┐                          │
│   │   WEIGHTED COMBINATION      │                          │
│   │   Based on target pose      │                          │
│   └─────────────────────────────┘                          │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Implementation**:
- Add pose detection to extraction service (MediaPipe Face Mesh)
- Classify each reference by head pose (yaw, pitch, roll)
- Store per-view embeddings separately in CharacterDNA v2:
  ```json
  {
    "version": "2.0",
    "views": {
      "front": {"embedding": "...", "quality": 0.95},
      "left_34": {"embedding": "...", "quality": 0.88},
      "right_34": {"embedding": "...", "quality": 0.82},
      "left_side": {"embedding": "...", "quality": 0.75}
    }
  }
  ```
- At inference time, blend views based on prompt analysis

**Expected Impact**: 40-60% better consistency for non-frontal views

---

### Direction 4: Negative Embedding Learning

**Concept**: Learn what the character should NOT look like to prevent drift and artifacts.

```
┌─────────────────────────────────────────────────────────────┐
│            NEGATIVE EMBEDDING SYSTEM                        │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   User Feedback                                             │
│   ┌─────────────────────────────────────────┐              │
│   │  "This doesn't look like my character"  │              │
│   │  [Image with wrong features]            │              │
│   └────────────────┬────────────────────────┘              │
│                    │                                        │
│                    ▼                                        │
│   ┌─────────────────────────────────────────┐              │
│   │      NEGATIVE EMBEDDING EXTRACTION      │              │
│   │  Extract features that are "wrong"      │              │
│   └────────────────┬────────────────────────┘              │
│                    │                                        │
│                    ▼                                        │
│   ┌─────────────────────────────────────────┐              │
│   │         NEGATIVE EMBEDDING BANK         │              │
│   │  • Wrong face shapes                    │              │
│   │  • Wrong hair styles                    │              │
│   │  • Wrong skin tones                     │              │
│   └────────────────┬────────────────────────┘              │
│                    │                                        │
│                    ▼                                        │
│   ┌─────────────────────────────────────────┐              │
│   │           INFERENCE TIME                │              │
│   │  Positive: character_embedding          │              │
│   │  Negative: avg(rejected_embeddings)     │              │
│   │  → Push away from negative features     │              │
│   └─────────────────────────────────────────┘              │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Implementation**:
- Add "This doesn't look right" button to UI
- Extract embedding from rejected images
- Store as `negative_embedding` in character DNA
- At inference, use as negative conditioning:
  ```python
  # Pseudo-code for IP-Adapter with negative
  positive_cond = face_embedding * weight
  negative_cond = negative_embedding * 0.3
  output = model(prompt, positive=positive_cond, negative=negative_cond)
  ```

**API Changes**:
```python
POST /v1/characters/{id}/negative-feedback
{
  "image_id": "uuid",
  "issue_type": "wrong_face_shape" | "wrong_style" | "other"
}
```

**Expected Impact**: Reduces "drift" and artifacts by 20-30%

---

### Direction 5: Character Consistency Scoring & Auto-Retry

**Concept**: Automatically evaluate output consistency and retry with adjusted parameters if below threshold.

```
┌─────────────────────────────────────────────────────────────┐
│          AUTO-CONSISTENCY VALIDATION PIPELINE               │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│   Generation                                                │
│   ┌──────────┐                                             │
│   │  sd.cpp  │                                             │
│   │ + IP-Ada │──────┐                                      │
│   └──────────┘      │                                      │
│                     ▼                                       │
│              ┌─────────────┐                               │
│              │  Output     │                               │
│              │  Image      │                               │
│              └──────┬──────┘                               │
│                     │                                       │
│                     ▼                                       │
│   ┌─────────────────────────────────────────┐              │
│   │      CONSISTENCY VALIDATOR              │              │
│   │  1. Extract face from output            │              │
│   │  2. Compute similarity to character DNA │              │
│   │  3. Score: 0.0 - 1.0                    │              │
│   └────────────────┬────────────────────────┘              │
│                    │                                        │
│          ┌─────────┴─────────┐                             │
│          ▼                   ▼                              │
│   ┌─────────────┐     ┌─────────────┐                      │
│   │ Score ≥ 0.7 │     │ Score < 0.7 │                      │
│   │   ACCEPT    │     │   RETRY     │                      │
│   └─────────────┘     └──────┬──────┘                      │
│                              │                              │
│                              ▼                              │
│                    ┌─────────────────┐                     │
│                    │ Adjust params:  │                     │
│                    │ • ↑ weight      │                     │
│                    │ • ↓ cfg_scale   │                     │
│                    │ • new seed      │                     │
│                    └────────┬────────┘                     │
│                             │                               │
│                             └──────► Retry (max 3x)         │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

**Implementation**:
- Add face detection + embedding extraction to worker post-processing
- Compute cosine similarity between output and character DNA
- Define quality thresholds:
  - `≥ 0.85`: Excellent match
  - `0.70-0.85`: Acceptable
  - `< 0.70`: Auto-retry with adjusted params
- Retry strategy:
  1. Increase IP-Adapter weight by 0.1
  2. Decrease CFG scale by 1.0
  3. Try different seed
- Report final consistency score to developer

**API Changes**:
```python
# Job response includes consistency metrics
{
  "job_id": "uuid",
  "status": "completed",
  "result_url": "...",
  "consistency": {
    "score": 0.87,
    "attempts": 2,
    "final_weight": 0.95
  }
}
```

**Expected Impact**: 90%+ of outputs meet consistency threshold (vs ~70% baseline)

---

## Upgrade Priority Matrix

| Direction | Impact | Effort | Dependencies | Priority |
|-----------|--------|--------|--------------|----------|
| 1. Iterative Refinement | High | Medium | UI changes | **P1** |
| 2. Context-Aware Weights | Medium | Low | LLM integration | **P2** |
| 3. Multi-View Enhancement | High | High | Pose detection | P3 |
| 4. Negative Embeddings | Medium | Medium | Feedback UI | P3 |
| 5. Auto-Consistency | High | High | Worker changes | **P2** |

### Recommended Roadmap

**Phase 1 (Quick Wins)**:
- Direction 2: Context-aware weights (low effort, immediate benefit)
- Direction 1: Basic "approve good output" feedback loop

**Phase 2 (Quality Boost)**:
- Direction 5: Auto-consistency scoring and retry
- Direction 4: Negative embedding from rejected outputs

**Phase 3 (Premium Features)**:
- Direction 3: Full multi-view pose-aware system
- Combine all directions into unified "Character Training" workflow

---

## Appendix: API Reference Summary

### Current Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/v1/characters` | Create character from images |
| GET | `/v1/characters` | List characters |
| GET | `/v1/characters/{id}` | Get character details |
| PATCH | `/v1/characters/{id}` | Update metadata |
| DELETE | `/v1/characters/{id}` | Delete character |
| GET | `/v1/characters/{id}/dna` | Get embeddings for inference |
| POST | `/v1/characters/{id}/references` | Add reference images |
| DELETE | `/v1/characters/{id}/references/{ref_id}` | Remove reference |

### Proposed New Endpoints (Upgrades)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/v1/characters/{id}/feedback` | Submit positive/negative feedback |
| GET | `/v1/characters/{id}/consistency-stats` | View consistency metrics |
| POST | `/v1/characters/{id}/retrain` | Trigger embedding refresh |
| GET | `/v1/characters/{id}/views` | Get per-view embeddings (v2) |
