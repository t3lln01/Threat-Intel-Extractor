import { Router, type IRouter } from "express";
import healthRouter from "./health";
import jobsRouter from "./jobs";
import uploadRouter from "./upload";

const router: IRouter = Router();

router.use(healthRouter);
router.use(jobsRouter);
router.use(uploadRouter);

export default router;
