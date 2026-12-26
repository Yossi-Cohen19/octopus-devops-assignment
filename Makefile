.PHONY: setup validate test status logs down

setup:
	./scripts/setup.sh

validate:
	./scripts/validate.sh

test:
	docker build --target test -t octopus-app:test ./app
	docker run --rm octopus-app:test npm test

status:
	docker compose ps

logs:
	docker compose logs -f --tail 50

down:
	docker compose down