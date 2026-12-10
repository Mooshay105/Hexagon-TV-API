import { ResultSet } from "@libsql/client";
import {
	parsePermissions,
	permissionFields,
	ReturnData,
	type Permission,
	type PermissionUpdate,
} from "./types";
import { runSQL } from "./database";
import { printErrorMessage } from "./messages";

/**
 * This function adds a user row to the database.
 * @param userId The user ID of the user.
 * @returns True if the user row was added, false otherwise.
 */

export async function addUserRow(userId: string): Promise<ReturnData<null>> {
	try {
		const dbResults: ResultSet = await runSQL(
			true,
			"INSERT INTO userPermissions (userId, isAdmin, canModifyPermissions, canModifyItems, canModifyCategories, canModifyAgeRatings) VALUES (?, 0, 0, 0, 0, 0) ON CONFLICT (userId) DO NOTHING;",
			true,
			[userId],
		);
		return dbResults.rowsAffected > 0
			? {
					status: "success",
					httpStatus: 200,
					analyticsEventType: "api.permissions.addUserRow",
					data: null,
			  }
			: {
					status: "server error",
					httpStatus: 500,
					analyticsEventType: "api.permissions.addUserRow.failed",
					data: null,
			  };
	} catch (error: any) {
		printErrorMessage(`Error adding user row: ${error}`);
		return {
			status: "server error",
			httpStatus: 500,
			analyticsEventType: "api.permissions.addUserRow.failed",
			data: null,
		};
	}
}

/**
 * This function updates a user's permissions in the database.
 * Permission flags that are not given keep their current value.
 * @param data The userId of the user to update and the permission flags to change.
 * @returns The status of the update.
 */

export async function updateUserPermissions(
	data: PermissionUpdate,
): Promise<ReturnData<null>> {
	try {
		await addUserRow(data.userId);
		const currentPermissions = (await getUserPermissions(data.userId)).data;

		if (currentPermissions == null) {
			return {
				status: "user not found",
				httpStatus: 404,
				analyticsEventType: "api.permissions.updateUserPermissions.failed",
				data: null,
			};
		}

		const values = permissionFields.map((field) =>
			(typeof data[field] === "boolean" ? data[field] : currentPermissions[field]) ? 1 : 0,
		);
		const dbResults: ResultSet = await runSQL(
			true,
			`UPDATE userPermissions SET ${permissionFields
				.map((field) => `${field} = ?`)
				.join(", ")} WHERE userId = ?;`,
			true,
			[...values, data.userId],
		);
		return dbResults.rowsAffected > 0
			? {
					status: "success",
					httpStatus: 200,
					analyticsEventType: "api.permissions.updateUserPermissions",
					data: null,
			  }
			: {
					status: "server error",
					httpStatus: 500,
					analyticsEventType: "api.permissions.updateUserPermissions.failed",
					data: null,
			  };
	} catch (error: any) {
		printErrorMessage(`Error updating user permissions: ${error}`);
		return {
			status: "server error",
			httpStatus: 500,
			analyticsEventType: "api.permissions.updateUserPermissions.failed",
			data: null,
		};
	}
}

/**
 * This function gets the user permissions from the database.
 * @param userId The user ID of the user.
 * @returns The given user's permissions.
 */

export async function getUserPermissions(
	userId: string,
): Promise<ReturnData<Permission>> {
	try {
		const dbResults: ResultSet = await runSQL(
			false,
			"SELECT * FROM userPermissions WHERE userId = ?",
			true,
			[userId],
		);

		if (dbResults.rows.length === 0) {
			return {
				status: "user not found",
				httpStatus: 404,
				analyticsEventType: "api.permissions.getUserPermissions.failed",
				data: null,
			};
		}

		return {
			status: "success",
			httpStatus: 200,
			analyticsEventType: "api.permissions.getUserPermissions",
			data: parsePermissions(dbResults)[0],
		};
	} catch (error: any) {
		printErrorMessage(`Error getting user permissions: ${error}`);
		return {
			status: "server error",
			httpStatus: 500,
			analyticsEventType: "api.permissions.getUserPermissions.failed",
			data: null,
		};
	}
}
