import { on } from "./limits.js";

export async function profiles(io, db, users) {
  const columns = new Set(await db.columns("accounts"));
  if (!columns.has("avatar"))
    await db.exec(
      "ALTER TABLE accounts ADD COLUMN avatar TEXT NOT NULL DEFAULT ''",
    );
  if (!columns.has("status"))
    await db.exec(
      "ALTER TABLE accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'online'",
    );
  const read = async (name) =>
    await db
      .prepare("SELECT avatar,status FROM accounts WHERE name=?")
      .get(name);
  io.on("connection", (socket) => {
    on(socket, "profile", async (request, ack) => {
      if (!users.has(socket.id) || typeof ack !== "function") return;
      if (!request) return ack(await read(socket.data.name));
      if (
        !["online", "idle", "dnd"].includes(request.status) ||
        typeof request.avatar !== "string" ||
        request.avatar.length > 64000 ||
        (request.avatar &&
          !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(request.avatar))
      )
        return ack({ error: "Geçersiz profil." });
      if (
        request.avatar &&
        Buffer.from(request.avatar.split(",")[1], "base64")
          .subarray(0, 8)
          .toString("hex") !== "89504e470d0a1a0a"
      )
        return ack({ error: "Avatar PNG olmalı." });
      await db
        .prepare("UPDATE accounts SET avatar=?,status=? WHERE name=?")
        .run(request.avatar, request.status, socket.data.name);
      const value = await read(socket.data.name);
      for (const user of users.values())
        if (user.name === socket.data.name) {
          Object.assign(user, value);
          io.to("server:" + user.server).emit("userUpdate", {
            id: user.id,
            ...value,
          });
        }
      ack(value);
    });
  });
  return read;
}
