"""
Matcher Service - Job matching with NATS consumer group.

Handles:
- Consuming pending jobs from NATS
- Finding available workers
- Assigning jobs with acknowledgments
- Retry logic and dead-letter handling
"""
