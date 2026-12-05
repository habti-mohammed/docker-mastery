const express = require("express");

const app = express();

app.get("/", (req, res) => {
    res.json({
        name: process.env.APP_NAME,
        version: process.env.APP_VERSION,
        environment: process.env.NODE_ENV
    });
});

app.listen(3000, "0.0.0.0", () => {
    console.log("Server running on port 3000");
});
