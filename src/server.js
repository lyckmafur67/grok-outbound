
import express from "express";
import dotenv from "dotenv";
import twilio from "twilio";

dotenv.config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 7777;

app.get("/", (req, res) => {
  res.send("Outbound AI Agent is running!");
});

app.get("/health", (req, res) => {
  res.json({
    status: "healthy",
    application: "outbound-ai-agent"
  });
});

// Initialize Twilio
const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

// Postman webhook: trigger a test call to your own phone
app.post("/api/test-call", async (req, res) => {
  try {
    // Protect the endpoint
    const secret = req.get("x-webhook-secret");

    if (!process.env.WEBHOOK_SECRET ||
        secret !== process.env.WEBHOOK_SECRET) {
      return res.status(401).json({
        error: "Unauthorized"
      });
    }

    const required = [
      "TWILIO_ACCOUNT_SID",
      "TWILIO_AUTH_TOKEN",
      "TWILIO_PHONE_NUMBER",
      "TEST_PHONE_NUMBER",
      "PUBLIC_BASE_URL"
    ];

    const missing = required.filter(
      key => !process.env[key]
    );

    if (missing.length) {
      return res.status(500).json({
        error: "Missing environment variables",
        missing
      });
    }

    const baseUrl = process.env.PUBLIC_BASE_URL.replace(/\/+$/, "");

    // Start the outbound call
    const call = await twilioClient.calls.create({
      to: process.env.TEST_PHONE_NUMBER,
      from: process.env.TWILIO_PHONE_NUMBER,
      url: `${baseUrl}/twiml/test`,
      method: "POST"
    });

    console.log("Test call initiated:", call.sid);

    return res.status(200).json({
      success: true,
      message: "Test call initiated!",
      callSid: call.sid,
      callStatus: call.status
    });

  } catch (error) {
    console.error("Test call error:", error.message);

    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Twilio requests these instructions when the call connects
app.post("/twiml/test", (req, res) => {
  const twiml = new twilio.twiml.VoiceResponse();

  twiml.say(
    "Hello! Your outbound AI agent is successfully connected to Twilio. This is your first test call."
  );

  twiml.hangup();

  res.type("text/xml").send(twiml.toString());
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
