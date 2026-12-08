const pool = require("./db");
const express = require("express");

const app = express();

app.use(express.json());

app.get("/", (req, res) => {
    res.json({
        message: "Product Management API",
        version: "1.0"
    });
});

app.get("/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        res.json({
            status: "OK",
            database: "Connected"
        });
    } catch (error) {
        console.error(error.message);

        res.status(503).json({
            status: "ERROR",
            database: "Disconnected"
        });
    }
});


app.get("/products", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM products"
        );

        res.json(rows);
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            message: "Database error"
        });
    }
});

app.post("/products", async (req, res) => {
    try {
        const { name, price } = req.body;

        if (
            typeof name !== "string" ||
            !name.trim() ||
            name.length > 100 ||
            typeof price !== "number" ||
            !Number.isFinite(price) ||
            price < 0 ||
            price > 99999999.99
        ) {
            return res.status(400).json({
                message: "Invalid name or price"
            });
        }

        const [result] = await pool.execute(
            "INSERT INTO products (name, price) VALUES (?, ?)",
            [name, price]
        );

        res.status(201).json({
            id: result.insertId,
            name,
            price
        });
    } catch (error) {
        console.error(error.message);
        res.status(500).json({
            message: "Database error"
        });
    }
});

app.listen(3000, "0.0.0.0", () => {
    console.log("Server running on port 3000");
});
