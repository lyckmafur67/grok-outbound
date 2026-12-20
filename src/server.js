
import express from "express";
import dotenv from "dotenv";

dotenv.config();

const app = express();

app.use(express.json());

app.get("/", (req, res) => {
  res.send("Outbound AI Agent is running!");
});

app.get("/health", (req, res) => {
  res.json({
    status: "healthy",
    application: "outbound-ai-agent"
  });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
