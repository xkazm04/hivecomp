import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_register_worker(client: AsyncClient):
    """Test worker registration."""
    response = await client.post(
        "/v1/workers/register",
        json={
            "name": "Test GPU Worker",
            "email": "gpu@example.com",
            "gpu_model": "RTX 4090",
            "vram_mb": 24576,
            "supported_models": ["sd-1.5", "sdxl-turbo", "sdxl-base", "flux-schnell", "flux-dev"],
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Test GPU Worker"
    assert "token" in data
    assert data["token"].startswith("hive_")
    assert data["gpu_model"] == "RTX 4090"


@pytest.mark.asyncio
async def test_register_worker_duplicate_email(client: AsyncClient, test_worker):
    """Test registering worker with existing email."""
    await test_worker  # Ensure worker exists

    response = await client.post(
        "/v1/workers/register",
        json={
            "name": "Another Worker",
            "email": "worker@example.com",  # Same as test_worker
            "gpu_model": "RTX 3080",
            "vram_mb": 10240,
            "supported_models": ["sd-1.5"],
        },
    )

    assert response.status_code == 409


@pytest.mark.asyncio
async def test_get_worker_profile(client: AsyncClient, test_worker):
    """Test getting worker profile."""
    worker, token = await test_worker

    response = await client.get(
        "/v1/workers/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["name"] == worker.name
    assert data["gpu_model"] == worker.gpu_model


@pytest.mark.asyncio
async def test_get_worker_earnings(client: AsyncClient, test_worker):
    """Test getting worker earnings."""
    worker, token = await test_worker

    response = await client.get(
        "/v1/workers/me/earnings",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert "total_earned" in data
    assert "pending_payout" in data
    assert "total_jobs" in data


@pytest.mark.asyncio
async def test_worker_unauthorized(client: AsyncClient):
    """Test accessing worker endpoint without auth."""
    response = await client.get("/v1/workers/me")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_worker_invalid_token(client: AsyncClient):
    """Test with invalid worker token."""
    response = await client.get(
        "/v1/workers/me",
        headers={"Authorization": "Bearer invalid_token"},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_accept_job(client: AsyncClient, test_developer, test_worker, db_session):
    """Test worker accepting a job."""
    developer, api_key = await test_developer
    worker, token = await test_worker

    # Create a job
    create_response = await client.post(
        "/v1/jobs",
        headers={"X-API-Key": api_key},
        json={
            "model": "sdxl-turbo",
            "width": 512,
            "height": 512,
            "steps": 4,
        },
    )
    job_id = create_response.json()["job_id"]

    # Manually assign job to worker for testing
    from app.models.job import Job, JobStatus
    from uuid import UUID

    job = await db_session.get(Job, UUID(job_id))
    job.worker_id = worker.id
    job.status = JobStatus.ASSIGNED
    await db_session.commit()

    # Accept the job
    response = await client.post(
        f"/v1/workers/jobs/{job_id}/accept",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "accepted"


@pytest.mark.asyncio
async def test_complete_job(client: AsyncClient, test_developer, test_worker, db_session):
    """Test worker completing a job."""
    developer, api_key = await test_developer
    worker, token = await test_worker

    # Create a job
    create_response = await client.post(
        "/v1/jobs",
        headers={"X-API-Key": api_key},
        json={
            "model": "sdxl-turbo",
            "width": 512,
            "height": 512,
            "steps": 4,
        },
    )
    job_id = create_response.json()["job_id"]

    # Set job to processing state
    from app.models.job import Job, JobStatus
    from uuid import UUID

    job = await db_session.get(Job, UUID(job_id))
    job.worker_id = worker.id
    job.status = JobStatus.PROCESSING
    await db_session.commit()

    # Complete the job
    response = await client.post(
        f"/v1/workers/jobs/{job_id}/complete",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "result_url": "https://storage.example.com/results/abc123.png",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "completed"
    assert "credits_earned" in data
