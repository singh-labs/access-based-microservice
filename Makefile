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
	pnpm openapi:generate

build:
	pnpm nx run-many --target=build --all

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
deploy-dev: build-push
	kubectl apply -k infra/k8s/overlays/dev

deploy-prod: build-push
	kubectl apply -k infra/k8s/overlays/prod

build-push:
	@echo "Building and pushing all images..."
	@docker build --target backend --build-arg APP_NAME=portal-backend --build-arg APP_DIR=apps/portal/backend --build-arg BUILD_TARGET=prune -t $(REGISTRY)/portal-backend:latest -f infra/docker/Dockerfile .
	@docker push $(REGISTRY)/portal-backend:latest
	@docker build --target frontend --build-arg APP_NAME=portal-frontend --build-arg APP_DIR=apps/portal/frontend --build-arg BUILD_TARGET=build -t $(REGISTRY)/portal-frontend:latest -f infra/docker/Dockerfile .
	@docker push $(REGISTRY)/portal-frontend:latest
	@docker build --target backend --build-arg APP_NAME=admin-api-backend --build-arg APP_DIR=apps/admin-api-ui/backend --build-arg BUILD_TARGET=prune -t $(REGISTRY)/admin-api-backend:latest -f infra/docker/Dockerfile .
	@docker push $(REGISTRY)/admin-api-backend:latest
	@docker build --target frontend --build-arg APP_NAME=admin-api-ui-frontend --build-arg APP_DIR=apps/admin-api-ui/frontend --build-arg BUILD_TARGET=build -t $(REGISTRY)/admin-api-ui-frontend:latest -f infra/docker/Dockerfile .
	@docker push $(REGISTRY)/admin-api-ui-frontend:latest
	@docker build --target backend --build-arg APP_NAME=notes-backend --build-arg APP_DIR=apps/notes/backend --build-arg BUILD_TARGET=prune -t $(REGISTRY)/notes-backend:latest -f infra/docker/Dockerfile .
	@docker push $(REGISTRY)/notes-backend:latest
	@docker build --target frontend --build-arg APP_NAME=notes-frontend --build-arg APP_DIR=apps/notes/frontend --build-arg BUILD_TARGET=build -t $(REGISTRY)/notes-frontend:latest -f infra/docker/Dockerfile .
	@docker push $(REGISTRY)/notes-frontend:latest
	@docker build --target frontend --build-arg APP_NAME=reports-frontend --build-arg APP_DIR=apps/reports/frontend --build-arg BUILD_TARGET=build -t $(REGISTRY)/reports-frontend:latest -f infra/docker/Dockerfile .
	@docker push $(REGISTRY)/reports-frontend:latest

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
	gcloud container clusters create-auto $(GKE_CLUSTER) --region=$(REGION) --project=$(PROJECT_ID)
	gcloud container clusters get-credentials $(GKE_CLUSTER) --region=$(REGION) --project=$(PROJECT_ID)
	helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
	helm repo update
	helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
		--namespace ingress-nginx --create-namespace
	@echo "✅ GCP setup complete."
