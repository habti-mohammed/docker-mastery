# Exercise 6 — Compose networking

## Why and how
Compose creates a project-scoped bridge network by default. Its embedded DNS resolves service names on shared networks. Each container has its own localhost. Published ports connect the host to a container; service-to-service traffic uses the destination's internal port. Prefer service names over fixed IP addresses because addresses can change on recreation.

Use one phase at a time. Save each YAML as a separate file if desired; run `docker compose -f phase-a.yaml up -d` and use the same `-f` argument for `down` before switching. The examples use your latest host port 8089 except Phase A (8088). All outputs are expected unless explicitly observed.

## Phase A — Default network
```mermaid
flowchart LR
 H[Host :8088] --> W[web :80]
 subgraph Default network
 C[client] --> W
 end
```
### Correction: compose.yaml
```yaml
services:
  web:
    image: nginx:alpine
    container_name: network-web
    restart: unless-stopped
    ports:
      - "8088:80"
  client:
    image: alpine:3.22
    container_name: network-client
    restart: unless-stopped
    command: sleep infinity
```

```bash
docker compose up -d
docker compose ps
docker network ls
docker compose exec client ping -c 3 web
docker compose exec client wget -qO- http://web:80
```
| Test from client | Expected | Why |
|---|---|---|
| ping web | Success | DNS and shared network |
| wget http://web:80 | Success | Internal port |
| wget http://localhost:80 | Failure | Client has no HTTP server |
| wget http://web:8088 | Failure | Host port is not Nginx's listening port |
| wget http://network-web:80 | Success | Container name resolves on shared network |

Bonus: remove ports, apply `docker compose up -d`; internal HTTP still works but host localhost:8088 no longer reaches this service. Restore ports for the next phase.

## Phase B — Custom network
Root-level networks declares resources; service-level networks joins them. The bridge driver is the usual single-host choice.
```mermaid
flowchart LR
 subgraph app-network
 C[client] --> W[web]
 end
```
### Correction
```yaml
services:
  web:
    image: nginx:alpine
    container_name: network-web
    restart: unless-stopped
    ports:
      - "8089:80"
    networks:
      - app-network
  client:
    image: alpine:3.22
    container_name: network-client
    restart: unless-stopped
    command: sleep infinity
    networks:
      - app-network
networks:
  app-network:
    driver: bridge
```

```bash
docker compose up -d
docker network inspect ex-6-networking_app-network
docker compose exec client wget -qO- http://web:80
```
Observed in our practice: subnet 172.25.0.0/16, gateway 172.25.0.1, client 172.25.0.2, web 172.25.0.3. These addresses are not guaranteed on another machine. Add `name: my-custom-network` under the network declaration to override the project prefix.

## Phase C — Isolation
```mermaid
flowchart LR
 subgraph app-network
 C[client] --> W[web]
 end
 subgraph private-network
 I[isolated]
 end
 I -. no direct access .- W
```
### Correction
```yaml
services:
  web:
    image: nginx:alpine
    container_name: network-web
    restart: unless-stopped
    ports:
      - "8089:80"
    networks:
      - app-network
  client:
    image: alpine:3.22
    container_name: network-client
    restart: unless-stopped
    command: sleep infinity
    networks:
      - app-network
  isolated:
    image: alpine:3.22
    container_name: network-isolated
    restart: unless-stopped
    command: sleep infinity
    networks:
      - private-network
networks:
  app-network:
    driver: bridge
  private-network:
    driver: bridge
```

```bash
docker compose up -d
docker compose exec client wget -qO- http://web:80
docker compose exec isolated ping -c 3 web
docker compose exec isolated wget -qO- http://web:80
```
First request succeeds; isolated tests fail by default. The name private-network does not block internet access. Published host ports may still provide an alternate route, so this is not a complete security boundary.

## Phase D — Multiple network membership
```mermaid
flowchart LR
 F[frontend] <-->|frontend-network| B[backend]
 B <-->|backend-network| D[database simulation]
 F -. no direct access .- D
```
The backend joins two networks and gets an IP on each. It does not automatically become an application proxy. The database here is Nginx, not a real database.
### Correction
```yaml
services:
  frontend:
    image: nginx:alpine
    container_name: network-frontend
    restart: unless-stopped
    ports:
      - "8089:80"
    networks:
      - frontend-network
  backend:
    image: alpine:3.22
    container_name: network-backend
    restart: unless-stopped
    command: sleep infinity
    networks:
      - frontend-network
      - backend-network
  database:
    image: nginx:alpine
    container_name: network-database
    restart: unless-stopped
    networks:
      - backend-network
networks:
  frontend-network:
    driver: bridge
  backend-network:
    driver: bridge
```

```bash
docker compose up -d
docker compose exec backend wget -qO- http://frontend:80
docker compose exec backend wget -qO- http://database:80
docker compose exec frontend ping -c 3 backend
docker compose exec frontend wget -qO- http://database:80
docker inspect network-backend --format '{{json .NetworkSettings.Networks}}'
```
First three tests should succeed; fourth fails. Inspect shows two network memberships and two IPv4 addresses. Phase D has not been confirmed by terminal output yet.

## Bonus — internal versus external
`internal: true` creates an externally isolated network. A service also attached to a normal network can still use that other network for outbound connectivity. `external: true` instead means Compose uses an existing network and does not manage its lifecycle. Example:
```yaml
networks:
  shared:
    external: true
    name: shared-lab
```
Create it first with `docker network create shared-lab`. These settings solve different problems. Clean up with `docker compose down`; remove the external network separately only when unused.
