// Hàm dùng chung cho các trang tra cứu port 1:1 của MiniMobile
window.HTC = {
  gwUser: "HTC.TV.MobileApp.API",
  gwPass: "HTC.TV.MobileApp.API",

  async postJson(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    return { status: res.status, data };
  },

  async getJson(url) {
    const res = await fetch(url);
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    return { status: res.status, data };
  },

  async putJson(url, body) {
    const res = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    return { status: res.status, data };
  },

  esc(v) {
    if (v === null || v === undefined) return "";
    return String(v).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c];
    });
  },

  renderTable(containerId, items, columns) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!items || !items.length) {
      el.innerHTML = "<div style='padding:12px;color:#5c6b80'>Không có dữ liệu phù hợp.</div>";
      return;
    }
    const cols = columns && columns.length ? columns : Object.keys(items[0]);
    let html = "<table><thead><tr>" + cols.map(function (c) { return "<th>" + HTC.esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>";
    for (const row of items) {
      html += "<tr>" + cols.map(function (c) {
        let val = row[c];
        if (val && typeof val === "object") val = JSON.stringify(val);
        return "<td>" + HTC.esc(val) + "</td>";
      }).join("") + "</tr>";
    }
    html += "</tbody></table>";
    el.innerHTML = html;
  },

  setStatus(id, ok, msg) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = "status " + (ok ? "ok" : "err");
    el.textContent = msg;
  }
};
