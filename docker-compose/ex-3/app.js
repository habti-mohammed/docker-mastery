const express = require("express");

const app = express();

app.get("/", (req, res) => {
    res.json({
        message: "Hello from Docker Compose",
        version: "1.0"
    });
});

app.get("/health", (req, res) => {
    res.json({
        status: "OK"
    });
});

app.listen(3000, "0.0.0.0", () => {
    console.log("Server running on port 3000");
});
