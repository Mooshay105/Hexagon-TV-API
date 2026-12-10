import { Router } from "express";
import {
	checkPermissionsAndAuthenticate,
	sendAnalyticsEvent,
} from "../../../utils/database";
import { getUserPermissions } from "../../../utils/permissions";
import { updateUserPermissions } from "../../../utils/permissions";
import { printEndpointReached } from "../../../utils/messages";

const router = Router();

router.post("/updateUserPermissions", async (req, res) => {
	const callerPermissions = (await getUserPermissions(req.body.userId)).data;
	const targetUserId =
		typeof req.body.targetUserId === "string" && req.body.targetUserId !== ""
			? req.body.targetUserId
			: req.body.userId;
	const isEscalation =
		!callerPermissions?.isAdmin &&
		(req.body.isAdmin !== undefined ||
			req.body.canModifyPermissions !== undefined ||
			(await getUserPermissions(targetUserId)).data?.isAdmin == true);

	if (
		!isEscalation &&
		(await checkPermissionsAndAuthenticate(
			req.body.userId,
			req.body.sessionId,
			true,
			callerPermissions?.canModifyPermissions,
		))
	) {
		const result = await updateUserPermissions({ ...req.body, userId: targetUserId });

		sendAnalyticsEvent(req.body.userId as string, result.analyticsEventType);
		res.status(result.httpStatus).json({ status: result.status });
	} else {
		sendAnalyticsEvent(
			req.body.userId as string,
			"api.permissions.updateUserPermissions.invalidCredentials",
		);
		res.status(403).json({ status: "invalid credentials" });
	}
	printEndpointReached(req, res);
});

export default router;
