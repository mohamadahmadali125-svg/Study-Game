(function(){
  'use strict';

  const DEV = window.SG_DEV_ACCOUNT || {
    username: "dev_master",
    email: "dev.master@studygaming.local",
    password: "DevMaster#2026!",
    playerName: "المطوّر الأعلى",
    role: "admin",
    banned: false,
    bp: 10000000,
    silver: 10000000,
    uc: 10000000,
    normal: 10000000,
    premium: 10000000
  };

  let auth = null;
  let db = null;
  let cloudReady = false;
  let currentUid = null;
  let currentAccountDoc = null;
  let saveTimer = null;

  function isConfigValid(cfg){
    return cfg && cfg.apiKey && !String(cfg.apiKey).startsWith("PUT_YOUR_") && cfg.projectId && !String(cfg.projectId).startsWith("PUT_YOUR_");
  }

  function usernameToEmail(username){
    const clean = String(username || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "_");
    return (clean || "player") + "@players.studygaming.local";
  }

  function initCloud(){
    const cfg = window.SG_FIREBASE_CONFIG;
    if(!window.firebase || !isConfigValid(cfg)){
      cloudReady = false;
      updateCloudBadge("وضع غير متصل — أضف إعدادات Firebase في public/cloud-config.js", false);
      return;
    }
    try{
      if(!firebase.apps.length){
        firebase.initializeApp(cfg);
      }
      auth = firebase.auth();
      db = firebase.firestore();
      cloudReady = true;
      updateCloudBadge("متصل بالسحابة (Firebase Firestore)", true);

      auth.onAuthStateChanged(async (user) => {
        if(!user){
          currentUid = null;
          currentAccountDoc = null;
          return;
        }
        currentUid = user.uid;
        await loadUserAccount(user.uid, user.email);
      });
    }catch(err){
      cloudReady = false;
      updateCloudBadge("خطأ في تهيئة السحابة: " + err.message, false);
    }
  }

  function updateCloudBadge(text, ok){
    const el = document.getElementById("cloudStatusBadge");
    if(!el) return;
    el.textContent = text;
    el.style.color = ok ? "#4ade80" : "#fbbf24";
  }

  function buildNewPlayerPayload(uid, username, playerName, email){
    return {
      uid,
      username,
      playerName: playerName || username,
      email,
      role: "player",
      banned: false,
      bp: 1200,
      silver: 800,
      uc: 0,
      normal: 2,
      premium: 1,
      points: 0,
      kills: 0,
      rounds: 0,
      accountLevel: 1,
      accountXp: 0,
      accountXpTotal: 0,
      map: 0,
      sgAppearance: { skin: "#f1c29b", hair: "#1e1b18" },
      sgEquipped: { outfits: "outfit_0", head: "cap", accessories: "glasses", pants: "pants_default", shoes: "shoes_default" },
      sgEquippedWeapon: "w_p92",
      sgEquippedAttachments: { muzzle: "", magazine: "", grip: "", scope: "", stock: "" },
      sgEquippedGear: { helmet: "", vest: "", bag: "g_bag1" },
      sgHeals: { h_bandage: 2, h_firstaid: 1, h_medkit: 0, h_painkiller: 1, h_energy: 1 },
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  }

  function buildDevPayload(uid, email){
    return {
      uid,
      username: DEV.username,
      playerName: DEV.playerName,
      email,
      role: "admin",
      banned: false,
      bp: DEV.bp,
      silver: DEV.silver,
      uc: DEV.uc,
      normal: DEV.normal,
      premium: DEV.premium,
      points: DEV.points || 5000,
      kills: DEV.kills || 999,
      rounds: DEV.rounds || 150,
      accountLevel: DEV.accountLevel || 100,
      accountXp: DEV.accountXp || 0,
      accountXpTotal: DEV.accountXpTotal || 999999,
      map: 0,
      sgAppearance: { skin: "#f1c29b", hair: "#1e1b18" },
      sgEquipped: { outfits: "outfit_0", head: "crown", accessories: "gold_chain", pants: "pants_default", shoes: "gold_boots" },
      sgEquippedWeapon: "w_awm",
      sgEquippedAttachments: { muzzle: "at_suppressor", magazine: "at_extquick", grip: "at_vertgrip", scope: "at_scope8x", stock: "at_stock" },
      sgEquippedGear: { helmet: "g_helmet3", vest: "g_vest3", bag: "g_bag4" },
      sgHeals: { h_bandage: 99, h_firstaid: 99, h_medkit: 99, h_painkiller: 99, h_energy: 99 },
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  }

  function applyAccountToGame(data){
    if(!window.st) return;
    window.st.playerName = data.playerName || data.username || "لاعب";
    window.st.bp = Number(data.bp ?? 1200);
    window.st.silver = Number(data.silver ?? 800);
    window.st.uc = Number(data.uc ?? 0);
    window.st.normal = Number(data.normal ?? 2);
    window.st.premium = Number(data.premium ?? 1);
    window.st.points = Number(data.points ?? 0);
    window.st.kills = Number(data.kills ?? 0);
    window.st.rounds = Number(data.rounds ?? 0);
    window.st.accountLevel = Number(data.accountLevel ?? 1);
    window.st.accountXp = Number(data.accountXp ?? 0);
    window.st.accountXpTotal = Number(data.accountXpTotal ?? 0);
    if(typeof data.map === "number") window.st.map = data.map;
    if(data.sgAppearance) window.st.sgAppearance = data.sgAppearance;
    if(data.sgEquipped) window.st.sgEquipped = data.sgEquipped;
    if(data.sgEquippedWeapon) window.st.sgEquippedWeapon = data.sgEquippedWeapon;
    if(data.sgEquippedAttachments) window.st.sgEquippedAttachments = data.sgEquippedAttachments;
    if(data.sgEquippedGear) window.st.sgEquippedGear = data.sgEquippedGear;
    if(data.sgHeals) window.st.sgHeals = data.sgHeals;

    currentAccountDoc = data;
    toggleAdminButton(data.role === "admin");
    if(typeof window.render === "function") window.render();
    if(window.charEngine && typeof window.charEngine.rebuild === "function") window.charEngine.rebuild();
  }

  function toggleAdminButton(isAdmin){
    const btn = document.getElementById("adminPanelBtn");
    if(btn) btn.style.display = isAdmin ? "inline-flex" : "none";
  }

  async function loadUserAccount(uid, email){
    if(!db) return;
    const ref = db.collection("accounts").doc(uid);
    const snap = await ref.get();
    if(!snap.exists){
      const isDev = (email === (DEV.email || usernameToEmail(DEV.username)));
      const payload = isDev
        ? buildDevPayload(uid, email)
        : buildNewPlayerPayload(uid, email.split("@")[0], email.split("@")[0], email);
      await ref.set(payload);
      const fresh = await ref.get();
      handleLoadedDoc(fresh.data());
      return;
    }
    handleLoadedDoc(snap.data());
  }

  async function handleLoadedDoc(data){
    if(!data) return;
    if(data.banned === true){
      setAuthMessage("هذا الحساب محظور من قِبل الإدارة ولا يمكنه الدخول.", true);
      if(auth) await auth.signOut();
      return;
    }
    applyAccountToGame(data);
    const loginScreen = document.getElementById("loginScreen");
    if(loginScreen) loginScreen.classList.remove("show");
  }

  function setAuthMessage(msg, isErr){
    const el = document.getElementById("authStatusMsg");
    if(!el) return;
    el.textContent = msg || "";
    el.style.color = isErr ? "#f87171" : "#61d9e8";
  }

  async function cloudRegister(){
    if(!cloudReady){
      setAuthMessage("السحابة غير مهيأة بعد — أضف بيانات Firebase في public/cloud-config.js", true);
      return;
    }
    const uEl = document.getElementById("authUsername");
    const pEl = document.getElementById("authPassword");
    const nEl = document.getElementById("authPlayerName");
    const username = (uEl?.value || "").trim().toLowerCase();
    const password = pEl?.value || "";
    const playerName = (nEl?.value || "").trim();

    if(username.length < 3 || !/^[a-z0-9._-]+$/.test(username)){
      return setAuthMessage("اسم المستخدم يجب أن يكون 3 أحرف إنجليزية/أرقام على الأقل بدون مسافات.", true);
    }
    if(username === DEV.username.toLowerCase()){
      return setAuthMessage("هذا اسم المستخدم محجوز لحساب المطوّر.", true);
    }
    if(password.length < 6){
      return setAuthMessage("كلمة المرور يجب أن تكون 6 أحرف على الأقل.", true);
    }

    const email = usernameToEmail(username);
    setAuthMessage("جاري إنشاء الحساب الجديد على السحابة...", false);
    try{
      const cred = await auth.createUserWithEmailAndPassword(email, password);
      const uid = cred.user.uid;
      const payload = buildNewPlayerPayload(uid, username, playerName || username, email);
      await db.collection("accounts").doc(uid).set(payload);
      applyAccountToGame(payload);
      setAuthMessage("تم إنشاء الحساب وتسجيل الدخول بنجاح!", false);
      const loginScreen = document.getElementById("loginScreen");
      if(loginScreen) loginScreen.classList.remove("show");
    }catch(err){
      setAuthMessage("تعذر إنشاء الحساب: " + err.message, true);
    }
  }

  async function cloudLogin(){
    if(!cloudReady){
      setAuthMessage("السحابة غير مهيأة بعد — أضف بيانات Firebase في public/cloud-config.js", true);
      return;
    }
    const uEl = document.getElementById("authUsername");
    const pEl = document.getElementById("authPassword");
    const username = (uEl?.value || "").trim().toLowerCase();
    const password = pEl?.value || "";

    if(!username || !password){
      return setAuthMessage("أدخل اسم المستخدم وكلمة المرور.", true);
    }

    const isDevLogin = (username === DEV.username.toLowerCase());
    const email = isDevLogin ? (DEV.email || usernameToEmail(DEV.username)) : usernameToEmail(username);

    setAuthMessage("جاري التحقق من الحساب...", false);
    try{
      let cred;
      try{
        cred = await auth.signInWithEmailAndPassword(email, password);
      }catch(signErr){
        // إذا كان دخول المطوّر لأول مرة وكلمة المرور مطابقة لإعدادات المطوّر، أنشئ حساب المطوّر تلقائياً
        if(isDevLogin && password === DEV.password){
          cred = await auth.createUserWithEmailAndPassword(email, password);
          await db.collection("accounts").doc(cred.user.uid).set(buildDevPayload(cred.user.uid, email));
        }else{
          throw signErr;
        }
      }
      await loadUserAccount(cred.user.uid, email);
    }catch(err){
      setAuthMessage("فشل تسجيل الدخول: " + err.message, true);
    }
  }

  async function cloudLogout(){
    if(auth && cloudReady){
      await auth.signOut();
    }
    toggleAdminButton(false);
    const loginScreen = document.getElementById("loginScreen");
    if(loginScreen) loginScreen.classList.add("show");
    setAuthMessage("تم تسجيل الخروج.", false);
  }

  function syncAccountToCloud(){
    if(!cloudReady || !db || !currentUid || !window.st) return;
    if(currentAccountDoc && currentAccountDoc.banned === true) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try{
        await db.collection("accounts").doc(currentUid).set({
          playerName: window.st.playerName || "",
          bp: Number(window.st.bp || 0),
          silver: Number(window.st.silver || 0),
          uc: Number(window.st.uc || 0),
          normal: Number(window.st.normal || 0),
          premium: Number(window.st.premium || 0),
          points: Number(window.st.points || 0),
          kills: Number(window.st.kills || 0),
          rounds: Number(window.st.rounds || 0),
          accountLevel: Number(window.st.accountLevel || 1),
          accountXp: Number(window.st.accountXp || 0),
          accountXpTotal: Number(window.st.accountXpTotal || 0),
          map: Number(window.st.map || 0),
          sgAppearance: window.st.sgAppearance || null,
          sgEquipped: window.st.sgEquipped || null,
          sgEquippedWeapon: window.st.sgEquippedWeapon || "",
          sgEquippedAttachments: window.st.sgEquippedAttachments || null,
          sgEquippedGear: window.st.sgEquippedGear || null,
          sgHeals: window.st.sgHeals || null,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }catch(e){}
    }, 350);
  }

  async function openAdminDashboard(){
    if(!cloudReady || !db || currentAccountDoc?.role !== "admin"){
      if(typeof window.note === "function") window.note("هذه اللوحة متاحة لحساب المطوّر فقط");
      return;
    }
    const modal = document.getElementById("modal");
    const title = document.getElementById("modalTitle");
    const body = document.getElementById("modalBody");
    if(!modal || !title || !body) return;

    title.textContent = "🛡️ لوحة تحكم المطوّر — إدارة الحسابات السحابية";
    body.innerHTML = "<p style='color:var(--muted)'>جاري جلب الحسابات من قاعدة البيانات...</p>";
    modal.classList.add("open");

    try{
      const snap = await db.collection("accounts").get();
      const rows = [];
      snap.forEach(doc => rows.push({ id: doc.id, ...doc.data() }));

      const totalCount = rows.length;
      const bannedCount = rows.filter(r => r.banned === true).length;

      body.innerHTML = `
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div><b>إجمالي الحسابات المنشئة:</b> <span style="color:var(--gold);font-size:16px">${totalCount}</span></div>
          <div><b>الحسابات المحظورة:</b> <span style="color:#f87171;font-size:16px">${bannedCount}</span></div>
          <button class="btn" onclick="window.sgCloud.openAdminDashboard()">↻ تحديث القائمة</button>
        </div>
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse;font-size:11px;background:#0d1b2a">
            <thead>
              <tr style="background:#16293d;color:var(--gold);text-align:right">
                <th style="padding:8px;border:1px solid #ffffff22">المستخدم</th>
                <th style="padding:8px;border:1px solid #ffffff22">الدور</th>
                <th style="padding:8px;border:1px solid #ffffff22">BP</th>
                <th style="padding:8px;border:1px solid #ffffff22">Silver</th>
                <th style="padding:8px;border:1px solid #ffffff22">قسائم (N/P)</th>
                <th style="padding:8px;border:1px solid #ffffff22">الحالة</th>
                <th style="padding:8px;border:1px solid #ffffff22">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => {
                const isBanned = r.banned === true;
                const isSelf = r.id === currentUid;
                return `
                  <tr>
                    <td style="padding:7px;border:1px solid #ffffff18"><b>${escapeHtml(r.username || r.playerName || r.id)}</b><br><small style="color:var(--muted)">${escapeHtml(r.playerName || "")}</small></td>
                    <td style="padding:7px;border:1px solid #ffffff18">${r.role === "admin" ? "مطوّر" : "لاعب"}</td>
                    <td style="padding:7px;border:1px solid #ffffff18">${Number(r.bp || 0).toLocaleString()}</td>
                    <td style="padding:7px;border:1px solid #ffffff18">${Number(r.silver || 0).toLocaleString()}</td>
                    <td style="padding:7px;border:1px solid #ffffff18">${Number(r.normal || 0)} / ${Number(r.premium || 0)}</td>
                    <td style="padding:7px;border:1px solid #ffffff18;color:${isBanned ? "#f87171" : "#4ade80"}">${isBanned ? "محظور" : "نشط"}</td>
                    <td style="padding:7px;border:1px solid #ffffff18;display:flex;gap:4px;flex-wrap:wrap">
                      ${isSelf ? "<small style='color:var(--muted)'>حسابك الحالي</small>" : `
                        <button class="btn" style="padding:4px 8px;font-size:10px" onclick="window.sgCloud.setBanStatus('${r.id}', ${!isBanned})">${isBanned ? "فك الحظر" : "حظر"}</button>
                        <button class="btn red" style="padding:4px 8px;font-size:10px" onclick="window.sgCloud.deleteAccountDoc('${r.id}')">حذف</button>
                      `}
                    </td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>`;
    }catch(err){
      body.innerHTML = `<div class="card" style="color:#f87171">تعذر قراءة الحسابات: ${escapeHtml(err.message)}</div>`;
    }
  }

  async function setBanStatus(targetUid, banned){
    if(!db || currentAccountDoc?.role !== "admin") return;
    await db.collection("accounts").doc(targetUid).update({
      banned: Boolean(banned),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if(typeof window.note === "function") window.note(banned ? "تم حظر الحساب" : "تم فك الحظر عن الحساب");
    await openAdminDashboard();
  }

  async function deleteAccountDoc(targetUid){
    if(!db || currentAccountDoc?.role !== "admin" || targetUid === currentUid) return;
    if(!confirm("هل أنت متأكد من حذف بيانات هذا الحساب نهائياً؟")) return;
    await db.collection("accounts").doc(targetUid).delete();
    if(typeof window.note === "function") window.note("تم حذف الحساب من قاعدة البيانات");
    await openAdminDashboard();
  }

  function escapeHtml(s){
    return String(s ?? "").replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  window.addEventListener("DOMContentLoaded", () => {
    initCloud();
  });

  window.sgCloud = {
    cloudRegister,
    cloudLogin,
    cloudLogout,
    syncAccountToCloud,
    openAdminDashboard,
    setBanStatus,
    deleteAccountDoc
  };

})();
