"""
Integration tests for the complete job flow.

Tests the job lifecycle:
1. Developer creates job
2. Job is published to NATS
3. Matcher assigns to worker
4. Worker completes job
5. Payment is processed
"""

import pytest
from uuid import UUID
from unittest.mock import AsyncMock, call

from shared.models import Job, JobStatus, Developer, Worker
from shared.schemas import JobCreate
from shared.constants import SUBJECT_JOB_PENDING


@pytest.mark.asyncio
async def test_create_job_publishes_to_nats(client, test_developer, mock_nats, db_session):
    """Test that creating a job publishes to NATS."""
    developer, api_key = await test_developer

    job_data = {
        "model": "sdxl-turbo",
        "width": 1024,
        "height": 1024,
        "steps": 4,
        "cfg_scale": 7.5,
        "sampler": "euler",
        "prompt_hash": "abc123",
        "is_nsfw": False,
        "developer_pubkey": "test_pubkey_base64",
        "payload_url": "https://example.com/payload",
        "callback_url": "https://example.com/callback",
    }

    response = await client.post(
        "/v1/jobs/",
        json=job_data,
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 201
    data = response.json()
    assert "id" in data
    assert data["status"] == "pending"

    # Verify NATS was called
    mock_nats.publish.assert_called_once()
    call_args = mock_nats.publish.call_args
    subject = call_args[0][0]
    assert "jobs.pending" in subject
    assert "sdxl-turbo" in subject


@pytest.mark.asyncio
async def test_create_job_reserves_credits(client, test_developer, mock_nats, db_session):
    """Test that creating a job reserves credits from developer."""
    developer, api_key = await test_developer
    initial_balance = developer.credits_balance
    initial_reserved = developer.credits_reserved

    job_data = {
        "model": "sdxl-turbo",
        "width": 1024,
        "height": 1024,
        "steps": 4,
        "cfg_scale": 7.5,
        "sampler": "euler",
        "prompt_hash": "abc123",
        "is_nsfw": False,
        "developer_pubkey": "test_pubkey_base64",
        "payload_url": "https://example.com/payload",
    }

    response = await client.post(
        "/v1/jobs/",
        json=job_data,
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 201
    data = response.json()

    # Refresh developer from DB
    await db_session.refresh(developer)

    # Credits should be reserved
    assert developer.credits_reserved > initial_reserved
    assert developer.credits_balance == initial_balance  # Balance unchanged, just reserved


@pytest.mark.asyncio
async def test_create_job_insufficient_credits(client, db_session, mock_nats):
    """Test that job creation fails with insufficient credits."""
    from services.api.security import generate_api_key

    # Create developer with low balance
    api_key, api_key_hash = generate_api_key()
    developer = Developer(
        email="poor@example.com",
        name="Poor Developer",
        api_key_hash=api_key_hash,
        credits_balance=1,  # Very low balance
        credits_reserved=0,
    )
    db_session.add(developer)
    await db_session.commit()

    job_data = {
        "model": "flux-dev",  # Expensive model
        "width": 1024,
        "height": 1024,
        "steps": 20,
        "cfg_scale": 7.5,
        "sampler": "euler",
        "prompt_hash": "abc123",
        "is_nsfw": False,
        "developer_pubkey": "test_pubkey_base64",
        "payload_url": "https://example.com/payload",
    }

    response = await client.post(
        "/v1/jobs/",
        json=job_data,
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 402  # Payment Required
    assert "Insufficient credits" in response.json()["detail"]


@pytest.mark.asyncio
async def test_cancel_pending_job(client, test_developer, mock_nats, db_session):
    """Test that cancelling a pending job releases reserved credits."""
    developer, api_key = await test_developer

    # Create a job
    job_data = {
        "model": "sdxl-turbo",
        "width": 1024,
        "height": 1024,
        "steps": 4,
        "cfg_scale": 7.5,
        "sampler": "euler",
        "prompt_hash": "abc123",
        "is_nsfw": False,
        "developer_pubkey": "test_pubkey_base64",
        "payload_url": "https://example.com/payload",
    }

    create_response = await client.post(
        "/v1/jobs/",
        json=job_data,
        headers={"X-API-Key": api_key},
    )
    job_id = create_response.json()["id"]

    # Get reserved credits
    await db_session.refresh(developer)
    reserved_after_create = developer.credits_reserved

    # Cancel the job
    cancel_response = await client.post(
        f"/v1/jobs/{job_id}/cancel",
        headers={"X-API-Key": api_key},
    )

    assert cancel_response.status_code == 200
    assert cancel_response.json()["status"] == "cancelled"

    # Verify credits released
    await db_session.refresh(developer)
    assert developer.credits_reserved < reserved_after_create


@pytest.mark.asyncio
async def test_get_job_details(client, test_developer, mock_nats, db_session):
    """Test getting job details."""
    developer, api_key = await test_developer

    # Create a job
    job_data = {
        "model": "sdxl-turbo",
        "width": 1024,
        "height": 1024,
        "steps": 4,
        "cfg_scale": 7.5,
        "sampler": "euler",
        "prompt_hash": "abc123",
        "is_nsfw": False,
        "developer_pubkey": "test_pubkey_base64",
        "payload_url": "https://example.com/payload",
    }

    create_response = await client.post(
        "/v1/jobs/",
        json=job_data,
        headers={"X-API-Key": api_key},
    )
    job_id = create_response.json()["id"]

    # Get job details
    get_response = await client.get(
        f"/v1/jobs/{job_id}",
        headers={"X-API-Key": api_key},
    )

    assert get_response.status_code == 200
    data = get_response.json()
    assert data["id"] == job_id
    assert data["model"] == "sdxl-turbo"
    assert data["width"] == 1024
    assert data["height"] == 1024


@pytest.mark.asyncio
async def test_list_jobs(client, test_developer, mock_nats, db_session):
    """Test listing developer's jobs."""
    developer, api_key = await test_developer

    # Create multiple jobs
    for i in range(3):
        job_data = {
            "model": "sdxl-turbo",
            "width": 512,
            "height": 512,
            "steps": 4,
            "cfg_scale": 7.5,
            "sampler": "euler",
            "prompt_hash": f"hash{i}",
            "is_nsfw": False,
            "developer_pubkey": "test_pubkey_base64",
            "payload_url": "https://example.com/payload",
        }
        await client.post(
            "/v1/jobs/",
            json=job_data,
            headers={"X-API-Key": api_key},
        )

    # List jobs
    response = await client.get(
        "/v1/jobs/",
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 200
    jobs = response.json()
    assert len(jobs) == 3


@pytest.mark.asyncio
async def test_unsupported_model_rejected(client, test_developer, mock_nats):
    """Test that unsupported models are rejected."""
    developer, api_key = await test_developer

    job_data = {
        "model": "unsupported-model-xyz",
        "width": 1024,
        "height": 1024,
        "steps": 4,
        "cfg_scale": 7.5,
        "sampler": "euler",
        "prompt_hash": "abc123",
        "is_nsfw": False,
        "developer_pubkey": "test_pubkey_base64",
        "payload_url": "https://example.com/payload",
    }

    response = await client.post(
        "/v1/jobs/",
        json=job_data,
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 400
    assert "Unsupported model" in response.json()["detail"]
