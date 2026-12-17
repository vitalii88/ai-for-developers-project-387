# Node and Go are the versions in mise.toml. Hexlet builds this file with a plain docker build, so they are not build args.
FROM node:26.14.0-alpine AS frontend
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY frontend/ ./
# tsc -b in the build also checks the tests, and they read the field-check cases shared with the backend
COPY api/validation-cases.json ../api/
RUN npm run build

FROM golang:1.27.4-alpine AS backend
WORKDIR /src
COPY backend/ ./
# modernc.org/sqlite is pure Go, so the binary needs no C library
RUN CGO_ENABLED=0 go build -o /out/server . && mkdir /out/data

# No shell or package manager; has /tmp, CA certificates, time zones and the nonroot user (65532)
FROM gcr.io/distroless/static-debian13:nonroot
WORKDIR /app
COPY --from=backend /out/server ./
# The server serves the frontend from static/ next to its binary
COPY --from=frontend /src/frontend/dist ./static
# The database goes to data/ in the working dir; nonroot must own it, also when a new named volume is mounted there
COPY --from=backend --chown=65532:65532 /out/data ./data
ENTRYPOINT ["/app/server"]
