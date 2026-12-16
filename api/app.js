import { readFileSync } from "node:fs";
import cors from "cors";
import express from "express";
import logger from "morgan";
import swaggerUi from "swagger-ui-express";
import { parse as parseYaml } from "yaml";

import { clientDistDir, corsOrigins } from "./config.js";
import { errorHandler, notFound } from "./middlewares/errors.js";
import { paginationHeaders } from "./middlewares/pagination.js";
import authRouter from "./routes/auth.js";
import floorsRouter from "./routes/floors.js";
import gamesRouter from "./routes/games.js";
import guessesRouter from "./routes/guesses.js";
import spotsRouter from "./routes/spots.js";
import uploadsRouter from "./routes/uploads.js";
import usersRouter from "./routes/users.js";

const openApiDocument = parseYaml(
  readFileSync(new URL("./openapi.yaml", import.meta.url), "utf8"),
);

const app = express();

// Allowed browser origins come from $CORS_ORIGIN (see config.js). The browser
// may only read non-standard response headers that are listed here.
app.use(
  cors({
    origin: corsOrigins,
    exposedHeaders: ["Location", ...paginationHeaders],
  }),
);

if (process.env.NODE_ENV !== "test") {
  app.use(logger("dev"));
}
app.use(express.json());

// The built client is served from the same origin as the API (one Render
// service). Without a build (development on Vite), / falls back to the docs.
app.use(express.static(clientDistDir));
app.get("/", (req, res) => res.redirect("/api-docs"));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));

// Every resource lives under /api/v1, so the client can reach the API through
// a same-origin proxy (see client/vite.config.js).
const apiRouter = express.Router();
apiRouter.use("/auth", authRouter);
apiRouter.use("/floors", floorsRouter);
apiRouter.use("/games", gamesRouter);
// Nested resource: the guesses of a game (/games/:id/guesses)
apiRouter.use("/games/:id/guesses", guessesRouter);
apiRouter.use("/spots", spotsRouter);
apiRouter.use("/uploads", uploadsRouter);
apiRouter.use("/users", usersRouter);
app.use("/api/v1", apiRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
