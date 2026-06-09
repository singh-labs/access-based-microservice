.PHONY: dev gen-types build lint lint\:fix format format\:check test typecheck clean deploy-dev deploy-prod destroy gcp-setup

# ──────────────────────────────────────────────
# Variables
# ──────────────────────────────────────────────
PROJECT_ID      := access-based-microservice
REGION          := us-central1
REGISTRY        := $(REGION)-docker.pkg.dev/$(PROJECT_ID)/gcp-portal
GKE_CLUSTER     := gcp-portal-cluster
DEV_NAMESPACE   := portal-dev
PROD_NAMESPACE  := portal-prod

# ──────────────────────────────────────────────
# Local Development
# ──────────────────────────────────────────────
dev:
	docker compose up --build

gen-types:
	npx openapi-typescript openapi/portal.yaml    -o libs/api-types/src/portal.ts
	npx openapi-typescript openapi/admin-api.yaml -o libs/api-types/src/admin-api.ts
	npx openapi-typescript openapi/notes.yaml     -o libs/api-types/src/notes.ts

build:
	docker compose build

# ──────────────────────────────────────────────
# Code Quality
# ──────────────────────────────────────────────
lint:
	pnpm lint

lint\:fix:
	pnpm lint:fix

format:
	pnpm format

format\:check:
	pnpm format:check

test:
	pnpm nx run-many --target=test --all

typecheck:
	pnpm nx run-many --target=typecheck --all

# ──────────────────────────────────────────────
# Docker
# ──────────────────────────────────────────────
clean:
	docker compose down -v --remove-orphans

# ──────────────────────────────────────────────
# GCP Deployment
# ──────────────────────────────────────────────
deploy-dev:
	kubectl apply -k infra/k8s/overlays/dev

deploy-prod:
	kubectl apply -k infra/k8s/overlays/prod

destroy:
	@echo "⚠️  This will delete ALL GCP resources for $(PROJECT_ID)."
	@read -p "Type 'yes' to confirm: " confirm && [ "$$confirm" = "yes" ] || exit 1
	gcloud container clusters delete $(GKE_CLUSTER) --region=$(REGION) --quiet
	gcloud artifacts repositories delete gcp-portal --location=$(REGION) --quiet
	@echo "✅ All GCP resources destroyed."

gcp-setup:
	gcloud services enable \
		container.googleapis.com \
		artifactregistry.googleapis.com \
		cloudidentity.googleapis.com \
		admin.googleapis.com \
		iam.googleapis.com \
		secretmanager.googleapis.com
	gcloud artifacts repositories create gcp-portal \
		--repository-format=docker \
		--location=$(REGION) \
		--description="GCP Portal Docker images" \
		2>/dev/null || echo "Artifact Registry already exists"
	gcloud auth configure-docker $(REGION)-docker.pkg.dev --quiet
	@echo "✅ GCP setup complete."
