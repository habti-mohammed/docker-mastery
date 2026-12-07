const express = require("express");

const app = express();

app.get("/", (req, res) => {
    res.json({
        message: "Hello Docker testing",
        version: "1.1"
    });
});

app.listen(3000, "0.0.0.0", () => {
    console.log("Server running on port 3000");
});
