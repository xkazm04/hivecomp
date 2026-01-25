import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_register_developer(client: AsyncClient):
    """Test developer registration."""
    response = await client.post(
        "/v1/developers/register",
        json={
            "email": "new@example.com",
            "name": "New Developer",
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "new@example.com"
    assert data["name"] == "New Developer"
    assert "api_key" in data
    assert data["api_key"].startswith("hive_")


@pytest.mark.asyncio
async def test_register_duplicate_email(client: AsyncClient, test_developer):
    """Test registering with existing email."""
    await test_developer  # Ensure developer exists

    response = await client.post(
        "/v1/developers/register",
        json={
            "email": "test@example.com",  # Same as test_developer
            "name": "Another Developer",
        },
    )

    assert response.status_code == 409
    assert "already registered" in response.json()["detail"]


@pytest.mark.asyncio
async def test_get_profile(client: AsyncClient, test_developer):
    """Test getting developer profile."""
    developer, api_key = await test_developer

    response = await client.get(
        "/v1/developers/me",
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["email"] == developer.email
    assert data["name"] == developer.name


@pytest.mark.asyncio
async def test_get_balance(client: AsyncClient, test_developer):
    """Test getting developer balance."""
    developer, api_key = await test_developer

    response = await client.get(
        "/v1/developers/me/balance",
        headers={"X-API-Key": api_key},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["credits_balance"] == developer.credits_balance
    assert "credits_available" in data


@pytest.mark.asyncio
async def test_rotate_api_key(client: AsyncClient, test_developer):
    """Test API key rotation."""
    developer, old_api_key = await test_developer

    # Rotate the key
    response = await client.post(
        "/v1/developers/me/api-key/rotate",
        headers={"X-API-Key": old_api_key},
    )

    assert response.status_code == 200
    data = response.json()
    new_api_key = data["api_key"]
    assert new_api_key != old_api_key
    assert new_api_key.startswith("hive_")

    # Old key should no longer work
    response = await client.get(
        "/v1/developers/me",
        headers={"X-API-Key": old_api_key},
    )
    assert response.status_code == 401

    # New key should work
    response = await client.get(
        "/v1/developers/me",
        headers={"X-API-Key": new_api_key},
    )
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_list_models(client: AsyncClient):
    """Test listing available models."""
    response = await client.get("/v1/developers/models")

    assert response.status_code == 200
    data = response.json()
    assert "models" in data
    assert len(data["models"]) > 0

    model = data["models"][0]
    assert "id" in model
    assert "name" in model
    assert "base_credits" in model


@pytest.mark.asyncio
async def test_unauthorized_access(client: AsyncClient):
    """Test accessing protected endpoint without auth."""
    response = await client.get("/v1/developers/me")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_invalid_api_key(client: AsyncClient):
    """Test with invalid API key."""
    response = await client.get(
        "/v1/developers/me",
        headers={"X-API-Key": "invalid_key"},
    )
    assert response.status_code == 401
