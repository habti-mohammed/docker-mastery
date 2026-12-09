# Exercise 7 — Express + MySQL

> Proposed guided lab and correction. Not yet executed together. Use disposable local data.

## Why this exercise exists

A real API needs persistent data. Express handles HTTP requests, MySQL stores records, and Compose connects and starts both services. The backend uses `mysql:3306`, not localhost, because the database runs in a different container. A connection pool reuses database connections instead of opening a new one for every request.

```mermaid
flowchart LR
 U[Browser or Postman] -->|localhost:8090| A[Express :3000]
 subgraph app-network
 A -->|mysql:3306| D[(MySQL)]
 end
 D --> V[(Named volume)]
```

## Phase A — Create the project

```text
ex-7-express-mysql/
├── app.js
├── package.json
├── package-lock.json
├── Dockerfile
├── .dockerignore
├── .gitignore
├── .env.example
├── compose.yaml
└── init.sql
```

Generate package files with `npm init -y` and `npm install express mysql2`. Commit the generated lockfile. Try writing the Compose file yourself before reading the correction: Node 22, MySQL 8.4, one shared network, one named volume, only backend port published.

### Dockerfile
```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY app.js ./
EXPOSE 3000
CMD ["node", "app.js"]
```

### .dockerignore and .gitignore
Use these entries in both files:
```gitignore
node_modules/
.env
.git/
```

### .env.example
```dotenv
MYSQL_ROOT_PASSWORD=replace_local_root_password
MYSQL_DATABASE=devops_db
MYSQL_USER=devops_user
MYSQL_PASSWORD=replace_local_app_password
BACKEND_PORT=8090
```
Copy with `cp .env.example .env` and choose local passwords. Never commit real credentials.

### init.sql
```sql
CREATE TABLE IF NOT EXISTS products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  price DECIMAL(10,2) NOT NULL
);
INSERT INTO products (name, price) VALUES ('Camera', 500), ('NVR', 1200);
```
The official MySQL image executes initialization scripts only when initializing an empty data directory. Changing this file later does not migrate an existing database.

### compose.yaml — correction
```yaml
services:
  backend:
    build: .
    image: devops-mysql-api:1.0
    ports:
      - "127.0.0.1:${BACKEND_PORT}:3000"
    environment:
      DB_HOST: mysql
      DB_PORT: 3306
      DB_NAME: ${MYSQL_DATABASE}
      DB_USER: ${MYSQL_USER}
      DB_PASSWORD: ${MYSQL_PASSWORD}
    restart: unless-stopped
    networks:
      - app-network
  mysql:
    image: mysql:8.4
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD}
      MYSQL_DATABASE: ${MYSQL_DATABASE}
      MYSQL_USER: ${MYSQL_USER}
      MYSQL_PASSWORD: ${MYSQL_PASSWORD}
    volumes:
      - mysql-data:/var/lib/mysql
      - ./init.sql:/docker-entrypoint-initdb.d/01-init.sql:ro
    restart: unless-stopped
    networks:
      - app-network
networks:
  app-network:
    driver: bridge
volumes:
  mysql-data:
```
The API receives only its own database credentials. MySQL has no published port. The SQL bind mount is read-only. The API port is bound to host loopback for this local exercise.

### app.js — correction
```javascript
const express = require('express');
const mysql = require('mysql2/promise');
const app = express();
app.use(express.json());
const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  connectionLimit: 5
});
app.get('/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({status: 'ok'});
});
app.get('/products', async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM products ORDER BY id');
  res.json(rows);
});
app.post('/products', async (req, res) => {
  const {name, price} = req.body || {};
  if (typeof name !== 'string' || !name.trim() || name.length > 100 || typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 99999999.99) {
    return res.status(400).json({error: 'Invalid product'});
  }
  const [result] = await pool.execute('INSERT INTO products (name, price) VALUES (?, ?)', [name.trim(), price]);
  res.status(201).json({id: result.insertId, name: name.trim(), price});
});
app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(500).json({error: 'Request failed'});
});
app.listen(3000, '0.0.0.0', () => console.log('API listening on 3000'));
```
Use Express 5 (current major for this example), which forwards rejected async handlers to error middleware. Parameterized queries keep user values separate from SQL syntax. The health endpoint checks database connectivity; the app can start before MySQL is ready, so early requests may fail. We will improve readiness in Exercise 8.

## Phase B — Run and verify
```bash
docker compose config
docker compose up -d --build
docker compose ps
docker compose logs -f mysql
```
Wait for MySQL initialization and final readiness, then Ctrl+C to stop following logs. Test:
```bash
curl http://localhost:8090/health
curl http://localhost:8090/products
curl -X POST http://localhost:8090/products -H 'Content-Type: application/json' -d '{"name":"Terminal","price":2500}'
curl http://localhost:8090/products
```
Expected: health ok, two seeded products, HTTP 201 for insertion, then three products. MySQL decimal values may appear as JSON strings.

```mermaid
sequenceDiagram
 participant U as Client
 participant A as Express
 participant D as MySQL
 U->>A: GET /products
 A->>D: SELECT * FROM products
 D-->>A: Rows
 A-->>U: JSON response
```

## Phase C — Persistence and troubleshooting
```bash
docker compose down
docker compose up -d
```
Wait for readiness and request products again. The third product should survive. Inspect with `docker compose exec mysql mysql -u devops_user -p devops_db` and run `SELECT * FROM products;`.

| Symptom | Check |
|---|---|
| ECONNREFUSED | MySQL readiness and internal port 3306 |
| ENOTFOUND | DB_HOST and shared network |
| Access denied | Credentials; existing volumes retain initialized users |
| Missing table | Initialization logs and existing data volume |
| Port already allocated | Change BACKEND_PORT and run compose up -d |

## Bonus challenges
Implement GET /products/:id, PUT /products/:id and DELETE /products/:id using parameterized queries and 404 for missing records. Verify persistence again. Try changing DB_HOST to localhost and explain why it fails; restore it afterward. Add a second network for the data layer when adding a frontend.

<details>
<summary>Why not publish MySQL port 3306?</summary>

The backend already reaches MySQL over the shared network. Publishing is only needed for host-side access, not container-to-container communication.
</details>

<details>
<summary>Does docker compose down delete products?</summary>

No, the named volume remains. `docker compose down -v` deletes it; use that command only for disposable data when intentionally resetting the lab.
</details>

## Next exercise
Redis caching, healthchecks and depends_on with service_healthy. This is a learning API, not a production-ready authenticated service.
