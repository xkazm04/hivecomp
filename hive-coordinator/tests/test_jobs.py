import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_create_job_success(client: AsyncClient, test_developer, test_worker):
    """Test creating a job with valid parameters."""
    developer, api_key = await test_developer

    response = await client.post(
        "/v1/jobs",
        headers={"X-API-Key": api_key},
        json={
            "model": "sdxl-turbo",
            "width": 512,
            "height": 512,
            "steps": 4,
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["status"] == "pending"
    assert data["model"] == "sdxl-turbo"
    assert "job_id" in data


@pytest.mark.asyncio
async def test_create_job_insufficient_credits(client: AsyncClient, db_session):
    """Test creating a job with insufficient credits."""
    from app.models.developer import Developer
    from app.core.security import generate_api_key, hash_api_key
    from uuid import uuid4

    # Create developer with no credits
    api_key = generate_api_key()
    developer = Developer(
        id=uuid4(),
        email="broke@example.com",
        name="Broke Developer",
        api_key_hash=hash_api_key(api_key),
        credits_balance=0,
    )
    db_session.add(developer)
    await db_session.commit()

    response = await client.post(
        "/v1/jobs",
        headers={"X-API-Key": api_key},
        json={
            "model": "sdxl-turbo",
            "width": 512,
            "height": 512,
            "steps": 4,
        },
    )

    assert response.status_code == 402
    assert "Insufficient credits" in response.json()["detail"]


@pytest.mark.asyncio
async def test_create_job_invalid_model(client: AsyncClient, test_developer):
    """Test creating a job with invalid model."""
    developer, api_key = await test_developer

    response = await client.post(
        "/v1/jobs",
        headers={"X-API-Key": api_key},
        json={
            "model": "invalid-model",
            "width": 512,
            "height": 512,
            "steps": 4,
        },
    )

    assert response.status_code == 400


@pytest.mark.asyncio
async def test_get_job(client: AsyncClient, test_developer, test_worker):
    """Test getting a job by ID."""
    developer, api_key = await test_developer
    await test_worker  # Ensure worker exists

    # Create a job first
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

    # Get the job
    response = await client.get(
        f"/v1/jobs/{job_id}",
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == job_id


@pytest.mark.asyncio
async def test_list_jobs(client: AsyncClient, test_developer):
    """Test listing developer's jobs."""
    developer, api_key = await test_developer

    response = await client.get(
        "/v1/jobs",
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 200
    data = response.json()
    assert "jobs" in data
    assert isinstance(data["jobs"], list)


@pytest.mark.asyncio
async def test_cancel_job(client: AsyncClient, test_developer, test_worker):
    """Test cancelling a pending job."""
    developer, api_key = await test_developer
    await test_worker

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

    # Cancel the job
    response = await client.post(
        f"/v1/jobs/{job_id}/cancel",
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "cancelled"
