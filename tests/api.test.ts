import { beforeEach, describe, expect, test } from "bun:test";
import { deletedFileKeys, resetDatabase, sessionIdFor, testDb } from "./setup";
import {
	addUserRow,
	getUserPermissions,
	updateUserPermissions,
} from "../src/utils/permissions";
import { addCategory, getCategories, updateCategory } from "../src/utils/category";
import { addItem, deleteItem, getItem, updateItem } from "../src/utils/items";
import { updateUserVideoProgress } from "../src/utils/videoProgress";
import updateUserPermissionsRouter from "../src/routes/WRITE/permissions/updateUserPermissions";

function fakeResponse() {
	return {
		statusCode: 0,
		body: undefined as any,
		status(code: number) {
			this.statusCode = code;
			return this;
		},
		json(body: any) {
			this.body = body;
			return this;
		},
	};
}

async function callRoute(router: any, key: string, body: any) {
	const res = fakeResponse();
	await router.handlers[key]({ body, query: {}, method: "POST", url: "/", socket: {} }, res);
	return res;
}

const baseItem = {
	id: 0,
	name: "Pilot",
	description: "The first one",
	urlName: "pilot",
	thumbnailURL: "https://utfs.io/f/thumbKey",
	dateReleased: "2025-01-01",
	ageRating: "PG",
	category: "drama",
	videoURL: "https://utfs.io/f/videoKey",
	isPartOfTVShow: 0,
	tvShowId: 0,
	type: "video",
} as any;

beforeEach(() => {
	resetDatabase();
	testDb.run("INSERT INTO ageRatings (ageRating, ageRatingInfo) VALUES ('PG', 'Parental guidance')");
});

describe("permissions", () => {
	test("new users get a row with every permission off", async () => {
		expect((await addUserRow("user_a")).status).toBe("success");
		const permissions = (await getUserPermissions("user_a")).data;
		expect(permissions).toMatchObject({
			userId: "user_a",
			isAdmin: false,
			canModifyPermissions: false,
			canModifyItems: false,
			canModifyCategories: false,
			canModifyAgeRatings: false,
		});
	});

	test("updating one permission keeps the others", async () => {
		await updateUserPermissions({ userId: "user_a", canModifyCategories: true });
		const result = await updateUserPermissions({ userId: "user_a", canModifyItems: true });
		expect(result.status).toBe("success");
		expect((await getUserPermissions("user_a")).data).toMatchObject({
			canModifyItems: true,
			canModifyCategories: true,
			isAdmin: false,
		});
	});

	test("an admin updates the target user, not themselves", async () => {
		await updateUserPermissions({ userId: "admin", isAdmin: true });
		const res = await callRoute(updateUserPermissionsRouter, "POST /updateUserPermissions", {
			userId: "admin",
			sessionId: sessionIdFor("admin"),
			targetUserId: "user_b",
			canModifyItems: true,
		});
		expect(res.statusCode).toBe(200);
		expect((await getUserPermissions("user_b")).data?.canModifyItems).toBe(true);
		expect((await getUserPermissions("admin")).data?.canModifyItems).toBe(false);
	});

	test("string flags do not grant permissions", async () => {
		await updateUserPermissions({ userId: "user_a", isAdmin: "false" } as any);
		expect((await getUserPermissions("user_a")).data?.isAdmin).toBe(false);
	});

	test("a permission manager who is not an admin cannot hand out admin rights", async () => {
		await updateUserPermissions({ userId: "manager", canModifyPermissions: true });
		await updateUserPermissions({ userId: "admin", isAdmin: true });
		const request = (body: any) =>
			callRoute(updateUserPermissionsRouter, "POST /updateUserPermissions", {
				userId: "manager",
				sessionId: sessionIdFor("manager"),
				...body,
			});

		expect((await request({ targetUserId: "user_b", isAdmin: true })).statusCode).toBe(403);
		expect((await request({ targetUserId: "admin", isAdmin: false })).statusCode).toBe(403);
		expect(
			(await request({ targetUserId: "admin", canModifyItems: false })).statusCode,
		).toBe(403);
		expect((await request({ targetUserId: "user_b", canModifyItems: true })).statusCode).toBe(
			200,
		);
		expect((await getUserPermissions("user_b")).data).toMatchObject({
			isAdmin: false,
			canModifyItems: true,
		});
		expect((await getUserPermissions("admin")).data?.isAdmin).toBe(true);
	});

	test("an empty targetUserId falls back to the caller", async () => {
		await updateUserPermissions({ userId: "admin", isAdmin: true });
		await callRoute(updateUserPermissionsRouter, "POST /updateUserPermissions", {
			userId: "admin",
			sessionId: sessionIdFor("admin"),
			targetUserId: "",
			canModifyItems: true,
		});
		expect((await getUserPermissions("")).data).toBeNull();
		expect((await getUserPermissions("admin")).data?.canModifyItems).toBe(true);
	});

	test("a user without permission rights is rejected", async () => {
		const res = await callRoute(updateUserPermissionsRouter, "POST /updateUserPermissions", {
			userId: "user_c",
			sessionId: sessionIdFor("user_c"),
			targetUserId: "user_c",
			isAdmin: true,
		});
		expect(res.statusCode).toBe(403);
		expect((await getUserPermissions("user_c")).data).toBeNull();
	});
});

describe("categories", () => {
	test("categories are added, read and updated by name", async () => {
		await addCategory({ id: 0, name: "Drama", urlName: "drama", isSeries: true });
		const [category] = (await getCategories()).data!;
		expect(category).toMatchObject({ name: "Drama", urlName: "drama", isSeries: true });

		const result = await updateCategory({ id: category.id, isSeries: false } as any);
		expect(result.status).toBe("success");
		expect((await getCategories()).data![0]).toMatchObject({
			name: "Drama",
			isSeries: false,
		});
	});
});

describe("items", () => {
	test("a series without a video can be added and deleted", async () => {
		const added = await addItem({ ...baseItem, type: "series", videoURL: undefined });
		expect(added.status).toBe("success");

		const deleted = await deleteItem({ id: 1 } as any);
		expect(deleted.status).toBe("success");
		expect(deletedFileKeys).toEqual([["thumbKey"]]);
	});

	test("updating an item without a new video keeps its video key", async () => {
		await addItem(baseItem);
		await updateItem({ id: 1, name: "Renamed" } as any);

		const item = (await getItem(1, "user_a")).data!;
		expect(item.name).toBe("Renamed");
		expect(item.videoURLKey).toBe("videoKey");
		expect(item.ageRatingInfo).toBe("Parental guidance");
	});

	test("items include the user's video progress", async () => {
		await addItem(baseItem);
		await updateUserVideoProgress({
			userId: "user_a",
			videoId: "1",
			progressThroughVideo: 42,
			isVideoCompleted: true,
		});
		await updateUserVideoProgress({
			userId: "user_a",
			videoId: "1",
			progressThroughVideo: 50,
			isVideoCompleted: true,
		});

		const item = (await getItem(1, "user_a")).data!;
		expect(item.progress).toBe(50);
		expect(item.isCompleted).toBe(true);
		expect(testDb.query("SELECT COUNT(*) AS count FROM continueWatching").get()).toEqual({
			count: 1,
		});
	});
});
