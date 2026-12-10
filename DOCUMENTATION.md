# Hexagon TV API Documentation

## Getting Started

1. Install [Bun](https://bun.sh).
2. Install the dependencies with `bun install`.
3. Copy `.env.example` to `.env.local` and fill in your keys. Bun loads `.env.local` automatically.
4. Create the database tables with [`schema.sql`](schema.sql) (for example `turso db shell <database> < schema.sql`).
5. Start the API with `bun run dev`.

| Script              | What it does                         |
| ------------------- | ------------------------------------ |
| `bun run dev`       | Starts the API on `PORT`.            |
| `bun run test`      | Runs the tests in `tests/`.          |
| `bun run typecheck` | Type checks `src/` with TypeScript.  |
| `bun run lint`      | Lints the project with ESLint.       |

The tests use an in-memory SQLite database built from `schema.sql`, and stand-ins for Clerk, UploadThing and PostHog, so they need no keys or network access.

---

## Configuration

| Variable                 | Description                                                                 |
| ------------------------ | --------------------------------------------------------------------------- |
| `NODE_ENV`               | `development` or `production`.                                              |
| `TURSO_DB_URL`           | The libsql URL of the Turso database.                                       |
| `TURSO_DB_AUTH_TOKEN_R`  | A read-only Turso token, used for every read.                               |
| `TURSO_DB_AUTH_TOKEN_RW` | A read-write Turso token, used for every write.                             |
| `UPLOADTHING_TOKEN`      | The UploadThing token, used for uploads and for deleting item files.        |
| `CLERK_SECRET_KEY`       | The Clerk secret key, used to check sessions.                               |
| `POSTHOG_KEY`            | The PostHog project key, used for analytics events.                         |
| `PORT`                   | The port to listen on (defaults to `8070`).                                 |
| `CORS_ORIGIN`            | The allowed CORS origin (defaults to `*`).                                  |
| `SHOW_ERROR_MESSAGES`    | Set to `true` to log server errors. Only applies when `NODE_ENV` is `development`. |

---

## Responses

Every endpoint answers with JSON. Read endpoints return:

```json
{ "status": "success", "data": [] }
```

Write endpoints return only `status`. The HTTP status code matches the result:

| HTTP | `status`                                                   |
| ---- | ---------------------------------------------------------- |
| 200  | `success`                                                  |
| 400  | `missing parameters`                                       |
| 403  | `invalid credentials`                                      |
| 404  | `item not found`, `category not found`, `user not found`, `age rating not found`, `video progress not found` |
| 500  | `server error`                                             |

---

## Authentication

Write endpoints need the caller's Clerk `userId` and an active Clerk `sessionId` in the JSON body. The session must belong to that user.

Some write endpoints also need a permission from the `userPermissions` table. A user with `isAdmin` passes every permission check.

| Permission             | Grants                                                 |
| ---------------------- | ------------------------------------------------------ |
| `isAdmin`              | Everything below.                                      |
| `canModifyPermissions` | `POST /permissions/updateUserPermissions`              |
| `canModifyItems`       | Adding, updating and deleting items, and file uploads. |
| `canModifyCategories`  | Adding, updating and deleting categories.              |
| `canModifyAgeRatings`  | Reserved for age rating management.                    |

Read endpoints take an optional `userId` query parameter, used for per-user data and analytics.

---

## Data Types

### Item

Videos, series and episodes are all items. Items with `type` `episode` are left out of `getItems` and `search`.

| Field            | Type    | Description                                                        |
| ---------------- | ------- | ------------------------------------------------------------------ |
| `id`             | number  | The id of the item.                                                |
| `name`           | string  | The name of the item.                                              |
| `description`    | string  | The description of the item.                                       |
| `urlName`        | string  | The name used in URLs.                                             |
| `thumbnailURL`   | string  | The UploadThing URL of the thumbnail.                              |
| `thumbnailURLKey`| string  | The UploadThing key of the thumbnail (set by the API).             |
| `dateReleased`   | string  | The release date.                                                  |
| `ageRating`      | string  | The age rating, matching `ageRatings.ageRating`.                   |
| `ageRatingInfo`  | string  | The age rating description (read only).                            |
| `category`       | string  | The category of the item.                                          |
| `videoURL`       | string  | The UploadThing URL of the video (empty for a series).             |
| `videoURLKey`    | string  | The UploadThing key of the video (set by the API).                 |
| `isPartOfTVShow` | boolean | Whether the item is an episode of a series.                        |
| `tvShowId`       | number  | The id of the series the episode belongs to (`0` if none).         |
| `type`           | string  | `video`, `series` or `episode`.                                    |
| `isInWatchlist`  | boolean | Whether the item is in the user's watchlist (read only).           |
| `progress`       | number  | The user's progress through the video (read only).                 |
| `isCompleted`    | boolean | Whether the user finished the video (read only).                   |

### Category

| Field      | Type    | Description                                   |
| ---------- | ------- | --------------------------------------------- |
| `id`       | number  | The id of the category.                       |
| `name`     | string  | The name of the category.                     |
| `urlName`  | string  | The name used in URLs.                        |
| `isSeries` | boolean | Whether the category holds series.            |

### Age Rating

| Field           | Type   | Description                     |
| --------------- | ------ | ------------------------------- |
| `id`            | number | The id of the age rating.       |
| `ageRating`     | string | The age rating, such as `PG`.   |
| `ageRatingInfo` | string | The description of the rating.  |

### Watchlist Entry

| Field    | Type   | Description                                  |
| -------- | ------ | -------------------------------------------- |
| `id`     | number | The id of the watchlist entry.               |
| `userId` | string | The user who owns the entry.                 |
| `itemId` | number | The id of the item.                          |
| `item`   | object | The raw item row.                            |

### Video Progress

| Field                  | Type    | Description                         |
| ---------------------- | ------- | ----------------------------------- |
| `userId`               | string  | The user.                           |
| `videoId`              | string  | The id of the item.                 |
| `progressThroughVideo` | number  | How far the user got.               |
| `isVideoCompleted`     | boolean | Whether the user finished it.       |

### Permissions

| Field                  | Type    |
| ---------------------- | ------- |
| `id`                   | number  |
| `userId`               | string  |
| `isAdmin`              | boolean |
| `canModifyPermissions` | boolean |
| `canModifyItems`       | boolean |
| `canModifyCategories`  | boolean |
| `canModifyAgeRatings`  | boolean |

---

## Endpoints

### Items

#### `GET /items/getItems`

Gets all items of a type.

| Query    | Required | Description                                    |
| -------- | -------- | ---------------------------------------------- |
| `userId` | Yes      | The user to get watchlist and progress for.    |
| `type`   | Yes      | `video`, `series` or `all`.                    |

Returns an array of [items](#item).

#### `GET /items/search`

Searches item names.

| Query    | Required | Description                     |
| -------- | -------- | ------------------------------- |
| `userId` | Yes      | The user who is searching.      |
| `type`   | Yes      | `video`, `series` or `all`.     |
| `query`  | Yes      | The text to search for.         |

Returns an array of [items](#item).

#### `POST /items/addItem`

Needs `canModifyItems`. The body is the caller's `userId` and `sessionId` plus the [item](#item) fields `name`, `description`, `urlName`, `thumbnailURL`, `dateReleased`, `ageRating`, `category` and `type`. `videoURL`, `isPartOfTVShow` and `tvShowId` are optional. The UploadThing keys are taken from the URLs.

#### `POST /items/updateItem`

Needs `canModifyItems`. The body is `userId`, `sessionId`, the item `id` and any [item](#item) fields to change. Fields that are left out keep their current value.

#### `DELETE /items/deleteItem`

Needs `canModifyItems`. The body is `userId`, `sessionId` and the item `id`. Also deletes the item's thumbnail and video from UploadThing.

### Categories

#### `GET /categories/getCategories`

Returns an array of [categories](#category).

#### `POST /categories/addCategory`

Needs `canModifyCategories`. The body is `userId`, `sessionId`, `name`, `urlName` and `isSeries`.

#### `POST /categories/updateCategory`

Needs `canModifyCategories`. The body is `userId`, `sessionId`, the category `id` and any of `name`, `urlName` and `isSeries`. Fields that are left out keep their current value.

#### `DELETE /categories/deleteCategory`

Needs `canModifyCategories`. The body is `userId`, `sessionId` and the category `id`.

### Age Ratings

#### `GET /ageRatings/getAgeRatings`

Returns an array of [age ratings](#age-rating).

### Watchlist

#### `GET /watchlist/getWatchlist`

| Query    | Required | Description                   |
| -------- | -------- | ----------------------------- |
| `userId` | Yes      | The user who owns the list.   |

Returns an array of [watchlist entries](#watchlist-entry).

#### `POST /watchlist/addToWatchlist`

Needs a valid session. The body is `userId`, `sessionId` and `itemId`. Adding an episode adds its series instead.

#### `DELETE /watchlist/deleteFromWatchlist`

Needs a valid session. The body is `userId`, `sessionId` and the watchlist entry `id`.

### Video Progress

#### `GET /videoProgress/getUserVideoProgress`

| Query     | Required | Description         |
| --------- | -------- | ------------------- |
| `userId`  | Yes      | The user.           |
| `videoId` | Yes      | The id of the item. |

Returns one [video progress](#video-progress) entry.

#### `POST /videoProgress/updateUserVideoProgress`

Needs a valid session. The body is `userId`, `sessionId`, `videoId`, `progressThroughVideo` and `isVideoCompleted`. Creates the progress entry the first time.

### Permissions

#### `GET /permissions/getUserPermissions`

| Query    | Required | Description |
| -------- | -------- | ----------- |
| `userId` | Yes      | The user.   |

Returns the user's [permissions](#permissions).

#### `POST /permissions/updateUserPermissions`

Needs `canModifyPermissions`. The body is the caller's `userId` and `sessionId`, the `targetUserId` of the user to change, and any permission flags to set. Flags that are left out keep their current value. Without `targetUserId`, the caller's own permissions are changed. Flags must be JSON booleans; other values are ignored. A user without a permissions row gets one with every flag off before the update.

Only admins can set `isAdmin` or `canModifyPermissions`, or change the permissions of an admin. Other callers get `403`.

```json
{
	"userId": "user_admin",
	"sessionId": "sess_123",
	"targetUserId": "user_editor",
	"canModifyItems": true
}
```

### Uploads

#### `/api/uploadthing`

The [UploadThing](https://uploadthing.com) route handler. It has two file routes:

| Route       | Accepts               |
| ----------- | --------------------- |
| `video`     | One video, up to 16MB. |
| `thumbnail` | One image, up to 4MB.  |

Both need `canModifyItems`. Send the caller's Clerk user ID and session ID in the `userid` and `sessionid` request headers. Put the returned file URLs in `thumbnailURL` and `videoURL` when adding an item.
