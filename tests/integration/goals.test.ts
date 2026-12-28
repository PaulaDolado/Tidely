import request from "supertest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/database";

describe("Goals Endpoints", () => {
  let token: string;

  beforeEach(async () => {
    await prisma.goalProgress.deleteMany({});
    await prisma.goal.deleteMany({});
    await prisma.user.deleteMany({});

    const response = await request(app).post("/auth/register").send({
      username: "goals",
      email: "goals@example.com",
      password: "Password123",
      name: "Goals User",
    });
    token = response.body.token;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  function authed() {
    return { Authorization: `Bearer ${token}` };
  }

  describe("POST /goals", () => {
    it("debería crear una meta con periodEnd calculado automáticamente", async () => {
      const response = await request(app).post("/goals").set(authed()).send({
        title: "Ejercicio 5 días",
        period: "weekly",
        targetValue: 5,
      });

      expect(response.status).toBe(201);
      expect(response.body.currentValue).toBe(0);
      expect(response.body.completed).toBe(false);
      expect(response.body.periodEnd).toBeTruthy();
    });
  });

  describe("GET /goals", () => {
    it("debería listar solo metas activas por defecto", async () => {
      await request(app).post("/goals").set(authed()).send({
        title: "Meta activa",
        period: "monthly",
        targetValue: 10,
      });

      const response = await request(app).get("/goals").set(authed());

      expect(response.status).toBe(200);
      expect(response.body.goals).toHaveLength(1);
    });
  });

  describe("Lista del año", () => {
    const annual = (title: string, year: number) => ({
      title,
      period: "annual",
      targetValue: 1,
      autoRenew: false,
      periodStart: `${year}-01-01T12:00:00.000Z`,
      periodEnd: `${year}-12-31T12:00:00.000Z`,
    });

    it("marca y desmarca un objetivo y guarda sus subobjetivos", async () => {
      const created = await request(app).post("/goals").set(authed()).send(annual("Aprender piano", 2026));
      expect(created.body.subgoals).toEqual([]);

      const subgoals = [
        { id: "a", title: "Comprar teclado", completed: true },
        { id: "b", title: "Tocar una canción", completed: false },
      ];
      const updated = await request(app).put(`/goals/${created.body.id}`).set(authed()).send({ subgoals, completed: true });
      expect(updated.status).toBe(200);
      expect(updated.body).toMatchObject({ subgoals, completed: true });

      const undone = await request(app).put(`/goals/${created.body.id}`).set(authed()).send({ completed: false });
      expect(undone.body).toMatchObject({ subgoals, completed: false });
    });

    it("filtra por año, con hechos y pendientes, en el orden en que se crearon", async () => {
      await request(app).post("/goals").set(authed()).send({ ...annual("Primero", 2026), completed: true });
      await request(app).post("/goals").set(authed()).send(annual("Segundo", 2026));
      await request(app).post("/goals").set(authed()).send(annual("Otro año", 2027));
      // Fin de 2026 guardado en hora local de América: en UTC ya es 1 de enero.
      await request(app)
        .post("/goals")
        .set(authed())
        .send({ ...annual("Hora local", 2026), periodEnd: "2027-01-01T04:59:59.999Z" });

      const response = await request(app).get("/goals?status=all&year=2026").set(authed());
      expect(response.body.goals.map((g: { title: string }) => g.title)).toEqual(["Primero", "Segundo", "Hora local"]);
    });

    it("de los semanales antiguos solo muestra el vigente, no las copias vencidas", async () => {
      const weekly = { title: "Leer", period: "weekly", targetValue: 5 };
      const old = await request(app)
        .post("/goals")
        .set(authed())
        .send({ ...weekly, periodStart: "2026-09-01T00:00:00.000Z", periodEnd: "2026-09-06T00:00:00.000Z" });
      await prisma.goal.update({ where: { id: old.body.id }, data: { expired: true } });
      const current = await request(app)
        .post("/goals")
        .set(authed())
        .send({ ...weekly, periodStart: "2026-12-28T00:00:00.000Z", periodEnd: "2027-01-03T00:00:00.000Z" });

      const response = await request(app).get("/goals?status=all&year=2026").set(authed());
      expect(response.body.goals.map((g: { id: number }) => g.id)).toEqual([current.body.id]);
    });

    it("rechaza un subobjetivo sin título", async () => {
      const created = await request(app).post("/goals").set(authed()).send(annual("Viajar", 2026));
      const response = await request(app)
        .put(`/goals/${created.body.id}`)
        .set(authed())
        .send({ subgoals: [{ id: "a", title: "  ", completed: false }] });
      expect(response.status).toBe(400);
    });
  });

  describe("POST /goals/:id/progress", () => {
    it("debería acumular progreso y completar la meta al alcanzar el objetivo", async () => {
      const created = await request(app).post("/goals").set(authed()).send({
        title: "Leer 3 días",
        period: "weekly",
        targetValue: 3,
        bonusPoints: 25,
      });

      await request(app)
        .post(`/goals/${created.body.id}/progress`)
        .set(authed())
        .send({ value: 1, note: "Día 1" });
      await request(app)
        .post(`/goals/${created.body.id}/progress`)
        .set(authed())
        .send({ value: 1, note: "Día 2" });
      const finalResponse = await request(app)
        .post(`/goals/${created.body.id}/progress`)
        .set(authed())
        .send({ value: 1, note: "Día 3" });

      expect(finalResponse.status).toBe(201);
      expect(finalResponse.body.goal.currentValue).toBe(3);
      expect(finalResponse.body.goal.completed).toBe(true);
      expect(finalResponse.body.justCompleted).toBe(true);
      expect(finalResponse.body.bonusPointsAwarded).toBe(25);
    });
  });

  describe("GET /goals/:id/analytics", () => {
    it("debería retornar % completado y racha", async () => {
      const created = await request(app).post("/goals").set(authed()).send({
        title: "Meditar",
        period: "weekly",
        targetValue: 7,
      });

      await request(app).post(`/goals/${created.body.id}/progress`).set(authed()).send({ value: 2 });

      const response = await request(app).get(`/goals/${created.body.id}/analytics`).set(authed());

      expect(response.status).toBe(200);
      expect(response.body.percentComplete).toBeGreaterThan(0);
      expect(response.body.streakDays).toBeGreaterThanOrEqual(1);
    });
  });

  describe("Ownership", () => {
    it("no debería permitir ver una meta de otro usuario", async () => {
      const created = await request(app).post("/goals").set(authed()).send({
        title: "Privada",
        period: "weekly",
        targetValue: 5,
      });

      const otherUser = await request(app).post("/auth/register").send({
        username: "otro_goals",
        email: "otro-goals@example.com",
        password: "Password123",
        name: "Otro",
      });

      const response = await request(app)
        .get(`/goals/${created.body.id}`)
        .set({ Authorization: `Bearer ${otherUser.body.token}` });

      expect(response.status).toBe(403);
    });
  });
});
