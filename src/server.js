
import express from "express";
import dotenv from "dotenv";
import twilio from "twilio";
import WebSocket from "ws";
import { Webhook } from "standardwebhooks";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 7777;

// Twilio client
const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

// xAI webhook verifier
const xaiWebhook = process.env.XAI_WEBHOOK_SECRET
  ? new Webhook(process.env.XAI_WEBHOOK_SECRET)
  : null;

app.get("/", (req, res) => {
  res.send("Outbound AI Agent is running!");
});

app.get("/health", (req, res) => {
  res.json({
    status: "healthy",
    application: "outbound-ai-agent"
  });
});

// xAI Direct SIP webhook.
// IMPORTANT: Keep this BEFORE express.json().
app.post(
  "/xai/sip-webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    try {
      if (!xaiWebhook) {
        return res.status(500).json({
          error: "XAI_WEBHOOK_SECRET is not configured"
        });
      }

      const event = xaiWebhook.verify(
        req.body,
        req.headers
      );

      if (event.type !== "realtime.call.incoming") {
        return res.status(200).json({
          received: true,
          ignored: event.type
        });
      }

      const callId = event.data?.call_id;

      if (!callId) {
        return res.status(400).json({
          error: "Missing call_id"
        });
      }

      console.log("Incoming xAI SIP call:", callId);

      // Acknowledge quickly, then connect to the call.
      res.status(200).json({ received: true });

      joinXaiCall(callId).catch((error) => {
        console.error("xAI call connection failed:", error);
      });

    } catch (error) {
      console.error("xAI webhook verification failed:", error.message);

      return res.status(401).json({
        error: "Invalid webhook signature"
      });
    }
  }
);

// Parse ordinary JSON routes after the raw webhook route.
app.use(express.json());

// Connect Railway to the incoming xAI SIP call.
async function joinXaiCall(callId) {
  const socketUrl =
    `wss://api.grok.com/v1/realtime?call_id=${encodeURIComponent(callId)}`;

  const ws = new WebSocket(socketUrl, {
    headers: {
      Authorization: `Bearer ${process.env.XAI_API_KEY}`
    }
  });

  ws.on("open", () => {
    console.log("Connected to xAI Realtime:", callId);

    ws.send(JSON.stringify({
      type: "session.update",
      session: {
        voice: process.env.XAI_VOICE || "eve",
        instructions:
          process.env.XAI_AGENT_INSTRUCTIONS ||
          "You are a friendly and professional lead qualification assistant. Introduce yourself, ask the caller how you can help, and qualify their needs naturally.",
        turn_detection: {
          type: "server_vad"
        }
      }
    }));

    ws.send(JSON.stringify({
      type: "response.create"
    }));
  });

  ws.on("message", (data) => {
    try {
      const event = JSON.parse(data.toString());
      console.log("xAI event:", event.type);

      if (event.type === "error") {
        console.error("xAI Realtime error:", event);
      }
    } catch (error) {
      console.error("Could not parse xAI event:", error.message);
    }
  });

  ws.on("error", (error) => {
    console.error("xAI WebSocket error:", error.message);
  });

  ws.on("close", (code, reason) => {
    console.log(
      "xAI WebSocket closed:",
      code,
      reason.toString()
    );
  });
}

// Existing Twilio outbound test endpoint.
app.post("/api/test-call", async (req, res) => {
  try {
    const secret = req.get("x-webhook-secret");

    if (
      !process.env.WEBHOOK_SECRET ||
      secret !== process.env.WEBHOOK_SECRET
    ) {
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

    const baseUrl = process.env.PUBLIC_BASE_URL
      .replace(/\/+$/, "");

    const call = await twilioClient.calls.create({
      to: process.env.TEST_PHONE_NUMBER,
      from: process.env.TWILIO_PHONE_NUMBER,
      url: `${baseUrl}/twiml/test`,
      method: "POST"
    });

    console.log("Test call initiated:", call.sid);

    return res.status(200).json({
      success: true,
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

// Temporary Twilio greeting test.
// We will replace this with the outbound SIP bridge later.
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
