# TypeSpec -> OpenAPI -> TS client and Go server code; written for GNU Make 3.81, the version macOS ships

# Where generate writes; check-generated points them at a temp dir
OPENAPI_DIR = $(CURDIR)/api
CLIENT_DIR = $(CURDIR)/frontend/src/client
SERVER_FILE = $(CURDIR)/backend/api/api.gen.go

.PHONY: generate check-generated

generate:
	npx --no -- tsp compile api/main.tsp --warn-as-error --option "@typespec/openapi3.emitter-output-dir=$(OPENAPI_DIR)"
	cd frontend && npx --no -- openapi-ts -i "$(OPENAPI_DIR)/openapi.yaml" -o "$(CLIENT_DIR)"
	cd backend && go tool oapi-codegen -config oapi-codegen.yaml -o "$(SERVER_FILE)" "$(OPENAPI_DIR)/openapi.yaml"

# Generates into a temp dir, so the working files stay untouched; generator output shows only on a failure
check-generated:
	@tmp=$$(mktemp -d) || exit 1; \
	if $(MAKE) --no-print-directory generate OPENAPI_DIR="$$tmp" CLIENT_DIR="$$tmp/client" SERVER_FILE="$$tmp/api.gen.go" >"$$tmp/generate.log" 2>&1; then \
		diff api/openapi.yaml "$$tmp/openapi.yaml" && \
		diff -r frontend/src/client "$$tmp/client" && \
		diff backend/api/api.gen.go "$$tmp/api.gen.go" || \
		{ status=$$?; echo "Generated code differs from the contract: run mise run generate" >&2; }; \
	else \
		status=$$?; cat "$$tmp/generate.log" >&2; echo "Generation failed" >&2; \
	fi; \
	rm -rf "$$tmp"; exit $${status:-0}
