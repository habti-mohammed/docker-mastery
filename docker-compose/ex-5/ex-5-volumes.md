# Exercise 5 — Docker storage

## Why storage matters
A container writable layer disappears when the container is removed. A named volume lives independently; a bind mount exposes a host path. A restart is not removal. Use named volumes for database persistence and bind mounts for local source editing. Neither is a backup. All credentials below are disposable examples, not production secrets.

```mermaid
flowchart LR
 A[Old container] -. removed .-> V[(Named volume)]
 B[New container] --> V
```

## Volumes, persistence and bind mounts

Create ex-5 with compose.yaml and .env only. No Dockerfile needed. Use disposable local test data.

### .env

```text
MYSQL_ROOT_PASSWORD=root123
MYSQL_DATABASE=devops_db
MYSQL_USER=devops_user
MYSQL_PASSWORD=devops123
```

### compose.yaml

```text
services:
  mysql:
    image: mysql:8.4
    container_name: devops-mysql
    restart: unless-stopped
    env_file:
      - .env
    volumes:
      - mysql-data:/var/lib/mysql
volumes:
  mysql-data:
```

```mermaid
flowchart LR
N0["MySQL container /var/lib/mysql"] --> N1["Named volume mysql-data"] --> N2["Docker-managed storage"]
```

### Phase A — Start and inspect

```text
docker compose config
docker compose up -d
docker compose logs -f mysql
```

Wait for ready for connections; Ctrl+C exits log following, not the database.

```text
docker volume ls
docker volume inspect ex-5_mysql-data
docker compose exec mysql mysql -u root -p
```

### Phase B — Persist data across container deletion

```text
USE devops_db;
CREATE TABLE customers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100),
    city VARCHAR(100)
);
INSERT INTO customers (name, city) VALUES
    ('Ahmed', 'Casablanca'), ('Youssef', 'Rabat'), ('Omar', 'Tanger');
SELECT * FROM customers;
exit;
```

```text
docker compose down
docker compose ps -a
docker volume ls
docker compose up -d
```

Wait for MySQL readiness, reconnect and run SELECT * FROM devops_db.customers; All three rows should survive.

### Phase C — Delete the volume

Destructive: run only in ex-5 with disposable data.

```text
docker compose down -v
docker volume ls
docker compose up -d
```

Wait until ready and reconnect.

```text
USE devops_db;
SHOW TABLES;
SELECT * FROM customers;
```

Expected: empty table list and error 1146 for customers. MYSQL_DATABASE creates the database again during initialization of an empty data directory, but not your table.

### Where is the volume stored?

```text
docker volume inspect ex-5_mysql-data
```

Typical Linux mountpoint: /var/lib/docker/volumes/ex-5_mysql-data/_data. On Docker Desktop with WSL2 this is inside a Linux virtual disk, commonly under %LOCALAPPDATA%\Docker\wsl. Check Docker Desktop disk image location for the exact path.

<details>
<summary>Is a volume a backup?</summary>

No. Deletion, corruption or host failure can still destroy data.

</details>

<details>
<summary>Why no published port?</summary>

We connect using docker compose exec inside the container.

</details>

## Bind mount — MySQL files on your host

Create ex-5-bind as a separate project. Copy the same MySQL .env from exercise 5.

### compose.yaml

```text
services:
  mysql:
    image: mysql:8.4
    container_name: mysql-bind
    restart: unless-stopped
    env_file:
      - .env
    volumes:
      - ./mysql-data:/var/lib/mysql
```

```mermaid
flowchart LR
N0["MySQL /var/lib/mysql"] --> N1["Bind mount"] --> N2["ex-5-bind/mysql-data on Windows"]
```

### Phase A — Observe files

```text
docker compose config
docker compose up -d
docker compose logs -f mysql
```

After readiness, inspect mysql-data in File Explorer. Typical files include ibdata1, auto.cnf and directories devops_db, mysql, sys. No top-level named volume declaration is needed.

### Phase B — Insert products

```text
docker compose exec mysql mysql -u root -p
```

```text
USE devops_db;
CREATE TABLE products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100),
    price DECIMAL(10,2)
);
INSERT INTO products (name, price) VALUES
    ('Camera', 500), ('NVR', 1200), ('Terminal', 2500);
SELECT * FROM products;
exit;
```

Look for mysql-data/devops_db/products.ibd (typical InnoDB file-per-table configuration). Do not edit database files manually.

### Phase C — Persistence

```text
docker compose down
docker compose up -d
```

Wait for readiness, reconnect and select all products. Expect three rows.

### Phase D — Compare down -v

```text
docker compose down -v
docker compose up -d
```

The host folder survives. Reconnect after readiness and verify the products again.

```text
docker inspect mysql-bind --format "{{json .Mounts}}"
docker volume ls
```

Expect Type: bind; Source: your host directory; Destination: /var/lib/mysql. The exact source path varies. Bind mounts do not appear as named volumes.

<details>
<summary>Why does down -v not delete the folder?</summary>

It is a host directory, not a Compose-managed volume.

</details>

## Bind mount — Node.js live development

Create ex-5-live. Goal: edit source on Windows without rebuilding.

### Project files

```text
app.js
package.json
package-lock.json
Dockerfile
.dockerignore
compose.yaml
```

Generate package.json and package-lock.json with these commands (or reuse your existing files). The lockfile is generated by npm, not written manually.

```text
npm init -y
npm install express
```

### app.js

```text
const express = require("express");
const app = express();
app.get("/", (req, res) => res.json({message: "Hello Docker", version: "1.0"}));
app.listen(3000, "0.0.0.0", () => console.log("Server running on port 3000"));
```

### Dockerfile

```text
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
EXPOSE 3000
CMD ["node", "app.js"]
```

### .dockerignore

```text
node_modules
.git
.env
```

### Phase A — compose.yaml

```text
services:
  backend:
    build: .
    image: devops-live-app:1.0
    ports:
      - "8087:3000"
    restart: unless-stopped
    volumes:
      - .:/app
      - /app/node_modules
    command: node --watch app.js
```

The original exercise suggested 8086; your actual configuration uses 8087. The bind mount hides the image’s /app directory. The anonymous volume at /app/node_modules keeps Linux dependencies separate; a fresh volume is normally populated from the image.

```mermaid
flowchart LR
N0["Windows source"] --> N1["Bind mount /app"] --> N2["Node process"]
```

```mermaid
flowchart LR
N0["Image dependencies"] --> N1["Anonymous volume"] --> N2["/app/node_modules"]
```

### Phase B — Edit and test

```text
docker compose config
docker compose up -d --build
docker compose ps -q
docker images
curl http://localhost:8087
```

Replace the route response with:

```text
app.get("/", (req, res) => {
    res.json({message: "Hello Docker testing", version: "1.1"});
});
```

Save and refresh. Node watch mode is intended to restart the process automatically, but in your Windows experiment it did not.

### Phase C — Troubleshoot and verify

```text
docker compose exec backend cat app.js
docker compose logs backend
curl http://localhost:8087
```

Your cat output showed the new code, but logs showed only the original startup. The bind mount worked; automatic restart did not. The exact cause of missed watch events was not verified.

```text
docker compose restart backend
curl http://localhost:8087
docker compose ps -q
docker images
```

Your manual restart worked: the new response appeared without rebuilding the image or recreating the container. A bind mount exposes updated files; a running Node process still needs to reload them.

### Git Bash path conversion

In your terminal, cat /app/app.js became C:/Program Files/Git/app/app.js. Use a relative path from WORKDIR or disable conversion for that command.

```text
docker compose exec backend cat app.js
MSYS_NO_PATHCONV=1 docker compose exec backend cat /app/app.js
```

<details>
<summary>Does restarting change the container ID?</summary>

No, a restart uses the same container.

</details>

<details>
<summary>Does a bind mount restart Node.js?</summary>

No. File visibility and process reload are separate.

</details>

<details>
<summary>Why use immutable images in production?</summary>

Versioned images provide repeatable deployments rather than relying on live host edits.

</details>

## Bonus challenge
Predict whether data survives stop, restart, down and down -v for each mount type. Verify using disposable data only.
