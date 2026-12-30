// Business rules for the live demo. They mirror 09_System_Design/api/main.py:
// tests/test_live_demo.py runs the same actions through both and compares the results.
(function (root) {
  const OVERDUE_HOURS = 48;
  const FINANCE_VIEW = ["Finance Controller", "Head of Procurement", "Procurement Manager"];
  const fail = (status, detail) => { throw Object.assign(new Error(detail), { status, detail }); };

  function requiredStages(amount) {
    const stages = ["Department Manager"];
    if (amount > 50000) stages.push("Finance Controller");
    if (amount > 250000) stages.push("Head of Procurement");
    return stages;
  }

  function exceptionType(r) {
    const o = r.order, i = o && o.invoice;
    if (!i) return null;
    if (o.accepted == null) return "Missing goods receipt";
    if (o.accepted !== r.qty) return "Accepted quantity mismatch";
    if (i.qty !== r.qty) return "Invoice quantity mismatch";
    if (i.amount !== r.amount) return "Invoice amount mismatch";
    return null;
  }

  function create(data) {
    const s = structuredClone(data);
    s.now = s.snapshot;
    s.audit = [];
    const find = (list, id) => list.find((x) => x.id === id);
    const actor = (id) => find(s.users, id) || fail(404, "User not found");
    const pending = (r) => r.approvals.find((a) => a.decision === "Pending");
    const log = (req, user, type, details) => s.audit.push({ req, at: s.now, user, type, details });
    const today = () => new Date(s.now * 1000).toISOString().slice(0, 10);

    const cases = new Map();
    for (const r of s.requisitions) {
      const type = exceptionType(r);
      if (type) cases.set(r.order.invoice.id, {
        id: r.order.invoice.id, req: r, type, status: "Open", assigned: null, history: [],
        qtyVariance: r.order.invoice.qty - r.qty,
        acceptedVariance: r.order.accepted == null ? null : r.order.accepted - r.qty,
        amountVariance: r.order.invoice.amount - r.amount,
      });
    }

    return {
      state: s, actor, pending, requiredStages,
      advance(hours) { s.now += hours * 3600; },
      ageHours: (a) => (s.now - a.assigned) / 3600,
      overdue: (a) => (s.now - a.assigned) / 3600 > OVERDUE_HOURS,

      createRequest(q) {
        if (!(q.qty > 0) || !(q.price > 0)) fail(422, "Quantity and unit price must be above zero");
        if (!(q.needed > today())) fail(400, "needed_by must be a future date");
        const user = find(s.users, q.requester) || fail(404, "Requester not found");
        if (user.role !== "Employee") fail(400, "Requester must have the Employee role");
        const vendor = find(s.vendors, q.vendor) || fail(404, "Vendor not found");
        if (q.category !== vendor.category) fail(400, "Category must match the selected vendor");
        const amount = q.qty * q.price;
        const id = Math.max(...s.requisitions.map((r) => r.id)) + 1;
        const r = { id, requester: user.id, vendor: vendor.id, department: user.department,
          category: q.category, item: q.item, qty: q.qty, price: q.price, amount,
          priority: q.priority || "Normal", needed: q.needed, created: s.now, status: "Pending",
          approvals: [{ stage: 1, role: "Department Manager", decision: "Pending", assigned: s.now, decided: null }],
          order: null };
        s.requisitions.push(r);
        log(id, user.id, "REQUEST_CREATED", "");
        return r;
      },

      list(userId) {
        const me = actor(userId);
        return s.requisitions.filter((r) => me.role !== "Employee" || r.requester === userId)
          .sort((a, b) => b.created - a.created || b.id - a.id);
      },

      queue(userId, { role, overdue } = {}) {
        if (actor(userId).role === "Employee") fail(403, "Employees cannot view the approval queue");
        return s.requisitions.map((r) => ({ r, a: pending(r) }))
          .filter(({ a }) => a && (!role || a.role === role) && a.assigned <= s.now)
          .filter(({ a }) => overdue == null || overdue === this.overdue(a))
          .sort((x, y) => x.a.assigned - y.a.assigned || x.r.id - y.r.id);
      },

      decide(reqId, userId, decision) {
        const me = actor(userId);
        const r = find(s.requisitions, reqId) || fail(404, "Requisition not found");
        if (r.status !== "Pending") fail(409, "Requisition is already finalized");
        const stage = pending(r);
        if (me.role !== stage.role) {
          log(reqId, userId, "APPROVAL_DENIED", `Stage ${stage.stage}`);
          fail(403, "This user role cannot decide this stage");
        }
        stage.decision = decision;
        stage.decided = s.now;
        const roles = requiredStages(r.amount);
        if (decision === "Rejected") r.status = "Rejected";
        else if (stage.stage < roles.length) {
          r.approvals.push({ stage: stage.stage + 1, role: roles[stage.stage], decision: "Pending", assigned: s.now, decided: null });
        } else r.status = "Approved";
        log(reqId, userId, "APPROVAL_DECIDED", `Stage ${stage.stage}: ${decision}`);
        return r;
      },

      exceptions(userId, status) {
        if (!FINANCE_VIEW.includes(actor(userId).role)) fail(403, "This role cannot view invoice exceptions");
        return [...cases.values()].filter((c) => !status || c.status === status).sort((a, b) => a.id - b.id);
      },

      updateException(id, { user, assigned, note, status }) {
        if (actor(user).role !== "Finance Controller") fail(403, "Only a Finance Controller can update invoice exceptions");
        const c = cases.get(id) || fail(404, "No exception found for this invoice");
        const text = (note || "").trim();
        const actions = [];
        if (assigned != null && assigned !== c.assigned) {
          const person = find(s.users, assigned) || fail(404, "Assignee not found");
          if (person.department !== "Finance") fail(400, "Exceptions can only be assigned to Finance users");
          actions.push(`Assigned to ${person.name}`);
        }
        if (status && status !== c.status) {
          if (!text) fail(400, "A note is required to resolve or reopen an exception");
          actions.push(status === "Resolved" ? "Resolved" : "Reopened");
        }
        if (!actions.length && !text) fail(400, "Nothing to update");
        if (assigned != null) c.assigned = assigned;
        if (status) c.status = status;
        c.history.push({ at: s.now, user, action: actions.join("; ") || "Note added", note: text });
        return c;
      },
    };
  }

  root.ProcurementEngine = { create, requiredStages, exceptionType, OVERDUE_HOURS };
})(globalThis);
