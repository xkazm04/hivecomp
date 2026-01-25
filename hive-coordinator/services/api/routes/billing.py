"""
Billing and credit management endpoints.
"""

from fastapi import APIRouter, HTTPException, status

from shared.models import Transaction, TransactionType
from shared.config import get_settings

from services.api.dependencies import DbSession, CurrentDeveloper, CurrentWorker

router = APIRouter()
settings = get_settings()


@router.post("/credits/add")
async def add_credits(
    amount: int,
    developer: CurrentDeveloper,
    db: DbSession,
    external_ref: str = None,
):
    """
    Add credits to developer account.

    In production, this would be called after payment verification
    (e.g., Stripe webhook). For testing, allows direct credit addition.
    """
    if amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Amount must be positive",
        )

    # Update balance
    developer.credits_balance += amount

    # Record transaction
    transaction = Transaction(
        transaction_type=TransactionType.CREDIT_PURCHASE,
        developer_id=developer.id,
        amount=amount,
        balance_after=developer.credits_balance,
        external_ref=external_ref,
        description=f"Credit purchase: {amount} credits",
    )
    db.add(transaction)
    await db.flush()

    return {
        "credits_added": amount,
        "new_balance": developer.credits_balance,
        "transaction_id": str(transaction.id),
    }


@router.get("/credits/balance")
async def get_credit_balance(
    developer: CurrentDeveloper,
):
    """Get current credit balance."""
    return {
        "credits_balance": developer.credits_balance,
        "credits_reserved": developer.credits_reserved,
        "credits_available": developer.credits_balance - developer.credits_reserved,
    }


@router.get("/worker/earnings")
async def get_worker_earnings(
    worker: CurrentWorker,
):
    """Get worker's earnings details."""
    available = worker.credits_earned - worker.credits_pending - worker.credits_withdrawn

    return {
        "credits_earned": worker.credits_earned,
        "credits_pending": worker.credits_pending,
        "credits_available": available,
        "credits_withdrawn": worker.credits_withdrawn,
        "total_jobs": worker.total_jobs_completed,
        "avg_job_value": (
            worker.credits_earned / worker.total_jobs_completed
            if worker.total_jobs_completed > 0
            else 0
        ),
    }


@router.post("/worker/withdraw")
async def request_withdrawal(
    amount: int,
    worker: CurrentWorker,
    db: DbSession,
):
    """
    Request a withdrawal of earnings.

    Minimum withdrawal amount is configured in settings.
    """
    if amount < settings.min_withdrawal_credits:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Minimum withdrawal is {settings.min_withdrawal_credits} credits",
        )

    available = worker.credits_earned - worker.credits_pending - worker.credits_withdrawn

    if amount > available:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient balance. Available: {available}",
        )

    # Mark as pending withdrawal
    worker.credits_pending += amount

    # Record transaction
    transaction = Transaction(
        transaction_type=TransactionType.WORKER_PAYOUT,
        worker_id=worker.id,
        amount=-amount,
        balance_after=available - amount,
        description=f"Withdrawal request: {amount} credits",
    )
    db.add(transaction)
    await db.flush()

    return {
        "status": "pending",
        "amount": amount,
        "transaction_id": str(transaction.id),
        "message": "Withdrawal request submitted. Processing may take 1-3 business days.",
    }


@router.get("/pricing")
async def get_pricing():
    """Get current pricing information."""
    from shared.constants import MODEL_BASE_COSTS

    return {
        "credits_per_dollar": 100,
        "platform_fee_percent": settings.platform_fee_percent,
        "min_withdrawal_credits": settings.min_withdrawal_credits,
        "model_base_costs": MODEL_BASE_COSTS,
        "multipliers": {
            "resolution": "pixels / (512 * 512)",
            "steps": "steps / 20",
        },
        "example_costs": [
            {"description": "SDXL Turbo 1024x1024 4 steps", "credits": 16},
            {"description": "SD 1.5 512x512 20 steps", "credits": 5},
            {"description": "Flux Dev 1024x1024 20 steps", "credits": 100},
        ],
    }
