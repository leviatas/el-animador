import { describe, expect, it } from "vitest";
import {
  blockedReason,
  checkPassword,
  registerPasswordUser,
  setStatus,
  upsertAdminPasswordUser,
  upsertGoogleUser,
} from "./users.js";

describe("cuentas", () => {
  it("las de usuario y contraseña quedan pendientes hasta que el admin las aprueba", () => {
    const user = registerPasswordUser({ username: "maria", password: "secreto123", displayName: "María" });
    expect(user.status).toBe("pending");
    expect(blockedReason(user)?.code).toBe("pending");
    expect(checkPassword(user, "secreto123")).toBe(true);
    expect(checkPassword(user, "otra")).toBe(false);
    const approved = setStatus(user.id, "active")!;
    expect(blockedReason(approved)).toBeNull();
    expect(approved.approved_at).not.toBeNull();
  });

  it("no deja repetir el usuario (sin importar mayúsculas)", () => {
    registerPasswordUser({ username: "Pepe", password: "secreto123", displayName: "Pepe" });
    expect(() => registerPasswordUser({ username: "pepe", password: "secreto123", displayName: "Otro" })).toThrow();
  });

  it("las de Google entran activas y el mail del admin queda como admin", () => {
    const user = upsertGoogleUser({ sub: "g1", email: "alguien@gmail.com", name: "Alguien", picture: null });
    expect(user.status).toBe("active");
    expect(user.role).toBe("user");
    const admin = upsertGoogleUser({ sub: "g2", email: "admin@example.com", name: "Admin", picture: null });
    expect(admin.role).toBe("admin");
    // Volver a entrar no duplica la cuenta.
    expect(upsertGoogleUser({ sub: "g1", email: "alguien@gmail.com", name: "Alguien", picture: null }).id).toBe(user.id);
  });

  it("el seed crea un admin y Google con el mismo mail se vincula a esa cuenta", () => {
    const seeded = upsertAdminPasswordUser("jefe@example.com", "clave-larga");
    const linked = upsertGoogleUser({ sub: "g3", email: "jefe@example.com", name: "Jefe", picture: null });
    expect(linked.id).toBe(seeded.id);
    expect(linked.role).toBe("admin");
  });
});
