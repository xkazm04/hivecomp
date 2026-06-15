"""
Developer registration and profile management endpoints.
"""

from fastapi import APIRouter, HTTPException, status

from shared.models import Developer
from shared.schemas import DeveloperCreate, DeveloperResponse, DeveloperBalance

from services.api.dependencies import DbSession, CurrentDeveloper
from services.api.security import generate_api_key

router = APIRouter()


@router.post("/register", response_model=dict, status_code=status.HTTP_201_CREATED)
async def register_developer(
    data: DeveloperCreate,
    db: DbSession,
):
    """
    Register a new developer account.

    Returns the API key which should be stored securely.
    The API key cannot be retrieved again after this response.
    """
    # Check if email already exists (case-insensitive: 'Alice@x' == 'alice@x').
    # DeveloperCreate normalizes via field_validator; func.lower() guards against
    # any other call sites and matches the unique functional index in migration 009.
    from sqlalchemy import func, select

    email = data.email.lower()
    result = await db.execute(
        select(Developer).where(func.lower(Developer.email) == email)
    )
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    # Generate API key
    api_key, api_key_hash = generate_api_key()

    # Create developer
    developer = Developer(
        email=email,
        name=data.name,
        api_key_hash=api_key_hash,
    )
    db.add(developer)
    await db.flush()

    return {
        "id": str(developer.id),
        "email": developer.email,
        "api_key": api_key,
        "message": "Store your API key securely. It cannot be retrieved again.",
    }


@router.get("/me", response_model=DeveloperResponse)
async def get_developer_profile(
    developer: CurrentDeveloper,
):
    """Get the current developer's profile."""
    return developer


@router.get("/me/balance", response_model=DeveloperBalance)
async def get_developer_balance(
    developer: CurrentDeveloper,
):
    """Get the current developer's credit balance."""
    return DeveloperBalance(
        credits_balance=developer.credits_balance,
        credits_reserved=developer.credits_reserved,
        credits_available=developer.credits_balance - developer.credits_reserved,
        total_spent=developer.total_spent,
        total_jobs=developer.total_jobs,
    )


@router.post("/me/api-key/rotate")
async def rotate_api_key(
    developer: CurrentDeveloper,
    db: DbSession,
):
    """
    Rotate the API key.

    Generates a new API key and invalidates the old one.
    """
    # Generate new API key
    new_api_key, new_api_key_hash = generate_api_key()

    # Update developer
    developer.api_key_hash = new_api_key_hash
    await db.flush()

    return {
        "api_key": new_api_key,
        "message": "API key rotated. Store the new key securely.",
    }


@router.get("/models")
async def list_available_models():
    """List all available models with their specifications."""
    from shared.constants import SUPPORTED_MODELS, MODEL_BASE_COSTS

    models = []
    for model in SUPPORTED_MODELS:
        models.append({
            "id": model,
            "base_cost": MODEL_BASE_COSTS.get(model, 10),
        })

    return {"models": models}
