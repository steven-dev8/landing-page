# syntax=docker/dockerfile:1
FROM golang:1.27.5-bookworm AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOMAXPROCS=2
COPY go.mod go.sum ./
RUN go mod download
COPY main.go auth.go http_config.go ./
RUN --mount=type=cache,target=/root/.cache/go-build \
    go build -p=1 -trimpath -ldflags="-s -w" -o /out/spotify-api .

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /out/spotify-api /spotify-api
WORKDIR /app
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/spotify-api"]
