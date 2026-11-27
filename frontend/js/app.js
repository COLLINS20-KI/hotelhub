(function () {
  "use strict";

  var API = "/api";
  var CURRENCY = "$";
  var ROOM_TYPES = ["Standard", "Deluxe", "Suite"];
  var PLACEHOLDER_IMG =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260"><rect width="100%" height="100%" fill="#dfe6ea"/><text x="50%" y="50%" fill="#6b7885" font-family="Arial" font-size="20" text-anchor="middle" dominant-baseline="middle">No image</text></svg>'
    );

  var app = document.getElementById("app");
  var nav = document.getElementById("nav");
  var toastEl = document.getElementById("toast");
  document.getElementById("year").textContent = new Date().getFullYear();

  var state = {
    token: localStorage.getItem("hh_token"),
    user: readStoredUser(),
    search: { checkIn: "", checkOut: "", guests: "1", type: "all", maxPrice: "" },
    redirect: null,
    editingRoom: null
  };

  /* ---------------- Helpers ---------------- */

  function readStoredUser() {
    try {
      return JSON.parse(localStorage.getItem("hh_user") || "null");
    } catch (e) {
      return null;
    }
  }

  function setAuth(token, user) {
    state.token = token;
    state.user = user;
    if (token) {
      localStorage.setItem("hh_token", token);
      localStorage.setItem("hh_user", JSON.stringify(user));
    } else {
      localStorage.removeItem("hh_token");
      localStorage.removeItem("hh_user");
    }
  }

  function esc(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function money(n) {
    return CURRENCY + Number(n).toFixed(2);
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function addDays(dateStr, days) {
    var d = new Date(dateStr + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + days);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  function nightsBetween(ci, co) {
    if (!ci || !co) return 0;
    var diff = (new Date(co + "T00:00:00Z") - new Date(ci + "T00:00:00Z")) / 86400000;
    return diff > 0 ? Math.round(diff) : 0;
  }

  var toastTimer = null;
  function toast(message, type) {
    toastEl.textContent = message;
    toastEl.className = "toast show " + (type || "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.className = "toast";
    }, 3200);
  }

  function api(path, options) {
    options = options || {};
    var headers = { "Content-Type": "application/json" };
    if (state.token) headers.Authorization = "Bearer " + state.token;
    return fetch(API + path, {
      method: options.method || "GET",
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res
        .json()
        .catch(function () {
          return {};
        })
        .then(function (data) {
          if (!res.ok) {
            if (res.status === 401 && state.token) {
              setAuth(null, null);
              renderNav();
            }
            throw new Error(data.error || "Request failed (" + res.status + ")");
          }
          return data;
        });
    });
  }

  function go(hash) {
    if (location.hash === hash) {
      router();
    } else {
      location.hash = hash;
    }
  }

  function fixImages(root) {
    var imgs = root.querySelectorAll("img");
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].addEventListener("error", function (e) {
        if (e.target.src !== PLACEHOLDER_IMG) e.target.src = PLACEHOLDER_IMG;
      });
    }
  }

  function showError(err) {
    app.innerHTML = '<div class="panel"><div class="error-box">' + esc(err.message) + "</div>" +
      '<a class="btn btn-secondary" href="#/">Back to home</a></div>';
  }

  /* ---------------- Navigation ---------------- */

  function renderNav() {
    var hash = location.hash || "#/";
    function cls(h) {
      return hash === h ? ' class="active"' : "";
    }
    var html = '<a href="#/"' + cls("#/") + ">Rooms</a>";
    if (state.user) {
      html += '<a href="#/bookings"' + cls("#/bookings") + ">My bookings</a>";
      if (state.user.role === "admin") html += '<a href="#/admin"' + cls("#/admin") + ">Admin</a>";
      html += '<span class="user-chip">Hi, ' + esc(state.user.name) + "</span>";
      html += '<button id="logoutBtn" type="button">Log out</button>';
    } else {
      html += '<a href="#/login"' + cls("#/login") + ">Log in</a>";
      html += '<a href="#/register"' + cls("#/register") + ">Sign up</a>";
    }
    nav.innerHTML = html;
    var logout = document.getElementById("logoutBtn");
    if (logout) {
      logout.addEventListener("click", function () {
        setAuth(null, null);
        toast("You have been logged out.", "success");
        renderNav();
        go("#/");
      });
    }
  }

  /* ---------------- Room card ---------------- */

  function roomCard(room) {
    var amenities = (room.amenities || [])
      .slice(0, 4)
      .map(function (a) {
        return '<span class="badge">' + esc(a) + "</span>";
      })
      .join("");
    return (
      '<article class="card">' +
      '<img src="' + esc(room.image_url || PLACEHOLDER_IMG) + '" alt="' + esc(room.name) + '" loading="lazy" />' +
      '<div class="card-body">' +
      "<div><span class=\"badge\">" + esc(room.type) + "</span></div>" +
      "<h3>" + esc(room.name) + "</h3>" +
      '<p class="muted">' + esc(room.description) + "</p>" +
      '<div class="amenities">' + amenities + "</div>" +
      '<p class="muted">Sleeps up to ' + esc(room.capacity) + "</p>" +
      '<div class="card-footer">' +
      '<div class="price">' + money(room.price_per_night) + " <small>/ night</small></div>" +
      '<a class="btn btn-small" href="#/room/' + esc(room.id) + '">View &amp; book</a>' +
      "</div></div></article>"
    );
  }

  /* ---------------- Home ---------------- */

  function renderHome() {
    var s = state.search;
    var typeOptions = ['<option value="all">All types</option>']
      .concat(
        ROOM_TYPES.map(function (t) {
          return '<option value="' + t + '"' + (s.type === t ? " selected" : "") + ">" + t + "</option>";
        })
      )
      .join("");

    app.innerHTML =
      '<section class="hero">' +
      "<h1>Find your perfect stay</h1>" +
      "<p>Search available rooms, compare prices and book in seconds.</p>" +
      '<form id="searchForm" class="search-form">' +
      '<div><label for="sCheckIn">Check-in</label><input type="date" id="sCheckIn" min="' + todayStr() + '" value="' + esc(s.checkIn) + '" /></div>' +
      '<div><label for="sCheckOut">Check-out</label><input type="date" id="sCheckOut" min="' + todayStr() + '" value="' + esc(s.checkOut) + '" /></div>' +
      '<div><label for="sGuests">Guests</label><input type="number" id="sGuests" min="1" max="10" value="' + esc(s.guests) + '" /></div>' +
      '<div><label for="sType">Room type</label><select id="sType">' + typeOptions + "</select></div>" +
      '<div><label for="sMax">Max price / night</label><input type="number" id="sMax" min="0" placeholder="Any" value="' + esc(s.maxPrice) + '" /></div>' +
      '<div><button class="btn" type="submit" style="width:100%">Search</button></div>' +
      "</form></section>" +
      '<div class="section-title"><h2>Available rooms</h2><span id="resultCount" class="muted"></span></div>' +
      '<div id="results" class="grid"><p class="muted">Loading rooms...</p></div>';

    var form = document.getElementById("searchForm");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      state.search = {
        checkIn: document.getElementById("sCheckIn").value,
        checkOut: document.getElementById("sCheckOut").value,
        guests: document.getElementById("sGuests").value || "1",
        type: document.getElementById("sType").value,
        maxPrice: document.getElementById("sMax").value
      };
      if ((state.search.checkIn && !state.search.checkOut) || (!state.search.checkIn && state.search.checkOut)) {
        toast("Please choose both check-in and check-out dates.", "error");
        return;
      }
      if (state.search.checkIn && state.search.checkOut && nightsBetween(state.search.checkIn, state.search.checkOut) < 1) {
        toast("Check-out must be after check-in.", "error");
        return;
      }
      loadRooms();
    });

    loadRooms();
  }

  function loadRooms() {
    var s = state.search;
    var params = [];
    if (s.type && s.type !== "all") params.push("type=" + encodeURIComponent(s.type));
    if (s.guests) params.push("guests=" + encodeURIComponent(s.guests));
    if (s.maxPrice) params.push("maxPrice=" + encodeURIComponent(s.maxPrice));
    if (s.checkIn && s.checkOut) {
      params.push("checkIn=" + encodeURIComponent(s.checkIn));
      params.push("checkOut=" + encodeURIComponent(s.checkOut));
    }
    var results = document.getElementById("results");
    var count = document.getElementById("resultCount");
    if (!results) return;

    api("/rooms" + (params.length ? "?" + params.join("&") : ""))
      .then(function (data) {
        if (!document.getElementById("results")) return;
        count.textContent = data.rooms.length + " room" + (data.rooms.length === 1 ? "" : "s") + " found";
        if (data.rooms.length === 0) {
          results.innerHTML = '<div class="empty" style="grid-column:1/-1">No rooms match your search. Try different dates or filters.</div>';
          return;
        }
        results.innerHTML = data.rooms.map(roomCard).join("");
        fixImages(results);
      })
      .catch(function (err) {
        if (document.getElementById("results")) {
          results.innerHTML = '<div class="error-box" style="grid-column:1/-1">' + esc(err.message) + "</div>";
        }
      });
  }

  /* ---------------- Room details + booking ---------------- */

  function renderRoom(id) {
    app.innerHTML = '<p class="muted">Loading...</p>';
    api("/rooms/" + encodeURIComponent(id))
      .then(function (data) {
        var room = data.room;
        var s = state.search;
        var ci = s.checkIn || "";
        var co = s.checkOut || "";
        var guestsDefault = Math.min(Number(s.guests) || 1, room.capacity);

        var amenities = room.amenities
          .map(function (a) {
            return '<span class="badge">' + esc(a) + "</span>";
          })
          .join(" ");

        app.innerHTML =
          '<p><a href="#/">&larr; Back to rooms</a></p>' +
          '<div class="panel" style="padding:0;overflow:hidden">' +
          '<img src="' + esc(room.image_url || PLACEHOLDER_IMG) + '" alt="' + esc(room.name) + '" style="width:100%;max-height:360px;object-fit:cover;display:block" />' +
          '<div style="padding:24px">' +
          '<span class="badge">' + esc(room.type) + "</span>" +
          "<h2>" + esc(room.name) + "</h2>" +
          "<p>" + esc(room.description) + "</p>" +
          '<div class="amenities">' + amenities + "</div>" +
          '<p class="muted">Sleeps up to ' + esc(room.capacity) + " guests</p>" +
          '<div class="price">' + money(room.price_per_night) + " <small>/ night</small></div>" +
          "</div></div>" +
          '<div class="panel"><h3>Book this room</h3>' +
          '<div id="bookError"></div>' +
          '<form id="bookForm">' +
          '<div class="form-grid">' +
          '<div class="form-row"><label for="bCheckIn">Check-in</label><input type="date" id="bCheckIn" min="' + todayStr() + '" value="' + esc(ci) + '" required /></div>' +
          '<div class="form-row"><label for="bCheckOut">Check-out</label><input type="date" id="bCheckOut" min="' + todayStr() + '" value="' + esc(co) + '" required /></div>' +
          '<div class="form-row"><label for="bGuests">Guests</label><input type="number" id="bGuests" min="1" max="' + esc(room.capacity) + '" value="' + guestsDefault + '" required /></div>' +
          "</div>" +
          '<div id="summary"></div>' +
          '<button class="btn" id="bookBtn" type="submit">Confirm booking</button>' +
          "</form></div>";

        fixImages(app);

        var inEl = document.getElementById("bCheckIn");
        var outEl = document.getElementById("bCheckOut");
        var summary = document.getElementById("summary");

        function updateSummary() {
          var nights = nightsBetween(inEl.value, outEl.value);
          if (!nights) {
            summary.innerHTML = '<p class="muted">Choose your dates to see the total price.</p>';
            return;
          }
          summary.innerHTML =
            '<div class="summary-line"><span>' + money(room.price_per_night) + " x " + nights + " night" + (nights === 1 ? "" : "s") + "</span><span>" + money(nights * room.price_per_night) + "</span></div>" +
            '<div class="summary-line total"><span>Total</span><span>' + money(nights * room.price_per_night) + "</span></div><br />";
        }

        inEl.addEventListener("change", function () {
          if (inEl.value) {
            outEl.min = addDays(inEl.value, 1);
            if (outEl.value && outEl.value <= inEl.value) outEl.value = "";
          }
          updateSummary();
        });
        outEl.addEventListener("change", updateSummary);
        if (inEl.value) outEl.min = addDays(inEl.value, 1);
        updateSummary();

        document.getElementById("bookForm").addEventListener("submit", function (e) {
          e.preventDefault();
          var errBox = document.getElementById("bookError");
          errBox.innerHTML = "";

          if (!state.token) {
            state.redirect = "#/room/" + room.id;
            toast("Please log in to book a room.", "error");
            go("#/login");
            return;
          }
          if (nightsBetween(inEl.value, outEl.value) < 1) {
            errBox.innerHTML = '<div class="error-box">Check-out must be after check-in.</div>';
            return;
          }

          var btn = document.getElementById("bookBtn");
          btn.disabled = true;
          btn.textContent = "Booking...";
          api("/bookings", {
            method: "POST",
            body: {
              roomId: room.id,
              checkIn: inEl.value,
              checkOut: outEl.value,
              guests: Number(document.getElementById("bGuests").value)
            }
          })
            .then(function () {
              toast("Booking confirmed!", "success");
              go("#/bookings");
            })
            .catch(function (err) {
              errBox.innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
              btn.disabled = false;
              btn.textContent = "Confirm booking";
            });
        });
      })
      .catch(showError);
  }

  /* ---------------- Login / Register ---------------- */

  function renderLogin() {
    if (state.user) return go("#/");
    app.innerHTML =
      '<div class="panel form-narrow"><h2>Log in</h2>' +
      '<div id="authError"></div>' +
      '<form id="loginForm">' +
      '<div class="form-row"><label for="lEmail">Email</label><input type="email" id="lEmail" required autocomplete="email" /></div>' +
      '<div class="form-row"><label for="lPassword">Password</label><input type="password" id="lPassword" required autocomplete="current-password" /></div>' +
      '<button class="btn" type="submit" style="width:100%">Log in</button>' +
      "</form>" +
      '<p class="muted" style="margin-top:16px">No account? <a href="#/register">Sign up</a></p></div>';

    document.getElementById("loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      api("/auth/login", {
        method: "POST",
        body: {
          email: document.getElementById("lEmail").value,
          password: document.getElementById("lPassword").value
        }
      })
        .then(afterAuth)
        .catch(function (err) {
          document.getElementById("authError").innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
        });
    });
  }

  function renderRegister() {
    if (state.user) return go("#/");
    app.innerHTML =
      '<div class="panel form-narrow"><h2>Create an account</h2>' +
      '<div id="authError"></div>' +
      '<form id="registerForm">' +
      '<div class="form-row"><label for="rName">Full name</label><input type="text" id="rName" required autocomplete="name" /></div>' +
      '<div class="form-row"><label for="rEmail">Email</label><input type="email" id="rEmail" required autocomplete="email" /></div>' +
      '<div class="form-row"><label for="rPassword">Password (min 6 characters)</label><input type="password" id="rPassword" minlength="6" required autocomplete="new-password" /></div>' +
      '<button class="btn" type="submit" style="width:100%">Sign up</button>' +
      "</form>" +
      '<p class="muted" style="margin-top:16px">Already have an account? <a href="#/login">Log in</a></p></div>';

    document.getElementById("registerForm").addEventListener("submit", function (e) {
      e.preventDefault();
      api("/auth/register", {
        method: "POST",
        body: {
          name: document.getElementById("rName").value,
          email: document.getElementById("rEmail").value,
          password: document.getElementById("rPassword").value
        }
      })
        .then(afterAuth)
        .catch(function (err) {
          document.getElementById("authError").innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
        });
    });
  }

  function afterAuth(data) {
    setAuth(data.token, data.user);
    renderNav();
    toast("Welcome, " + data.user.name + "!", "success");
    var target = state.redirect || "#/";
    state.redirect = null;
    go(target);
  }

  /* ---------------- My bookings ---------------- */

  function renderBookings() {
    if (!state.token) {
      state.redirect = "#/bookings";
      toast("Please log in to see your bookings.", "error");
      return go("#/login");
    }
    app.innerHTML = '<div class="section-title"><h2>My bookings</h2></div><div id="bookingList"><p class="muted">Loading...</p></div>';

    api("/bookings/mine")
      .then(function (data) {
        var list = document.getElementById("bookingList");
        if (!list) return;
        if (data.bookings.length === 0) {
          list.innerHTML = '<div class="empty">You have no bookings yet. <a href="#/">Browse rooms</a></div>';
          return;
        }
        list.innerHTML = data.bookings
          .map(function (b) {
            var nights = nightsBetween(b.check_in, b.check_out);
            return (
              '<div class="booking">' +
              '<img src="' + esc(b.room_image || PLACEHOLDER_IMG) + '" alt="' + esc(b.room_name) + '" />' +
              '<div class="booking-info">' +
              "<h4>" + esc(b.room_name) + ' <span class="badge ' + esc(b.status) + '">' + esc(b.status) + "</span></h4>" +
              '<div class="muted">' + esc(b.check_in) + " &rarr; " + esc(b.check_out) + " &middot; " + nights + " night" + (nights === 1 ? "" : "s") + " &middot; " + esc(b.guests) + " guest" + (b.guests === 1 ? "" : "s") + "</div>" +
              '<div class="price">' + money(b.total_price) + "</div></div>" +
              (b.status === "confirmed"
                ? '<button class="btn btn-danger btn-small" data-cancel="' + esc(b.id) + '">Cancel</button>'
                : "") +
              "</div>"
            );
          })
          .join("");
        fixImages(list);

        var buttons = list.querySelectorAll("[data-cancel]");
        for (var i = 0; i < buttons.length; i++) {
          buttons[i].addEventListener("click", function (e) {
            var bookingId = e.target.getAttribute("data-cancel");
            if (!window.confirm("Cancel this booking?")) return;
            api("/bookings/" + encodeURIComponent(bookingId), { method: "DELETE" })
              .then(function () {
                toast("Booking cancelled.", "success");
                renderBookings();
              })
              .catch(function (err) {
                toast(err.message, "error");
              });
          });
        }
      })
      .catch(showError);
  }

  /* ---------------- Admin ---------------- */

  function renderAdmin() {
    if (!state.user || state.user.role !== "admin") {
      toast("Admin access required.", "error");
      return go("#/");
    }
    app.innerHTML = '<div class="section-title"><h2>Admin dashboard</h2></div><p class="muted">Loading...</p>';

    Promise.all([api("/admin/stats"), api("/rooms"), api("/admin/bookings")])
      .then(function (results) {
        var stats = results[0];
        var rooms = results[1].rooms;
        var bookings = results[2].bookings;
        var editing = state.editingRoom
          ? rooms.filter(function (r) {
              return r.id === state.editingRoom;
            })[0]
          : null;
        if (!editing) state.editingRoom = null;
        var r = editing || { name: "", type: "Standard", description: "", price_per_night: "", capacity: "", amenities: [], image_url: "" };

        var typeOptions = ROOM_TYPES.map(function (t) {
          return '<option value="' + t + '"' + (r.type === t ? " selected" : "") + ">" + t + "</option>";
        }).join("");

        var roomRows = rooms
          .map(function (room) {
            return (
              "<tr><td>" + esc(room.name) + "</td><td>" + esc(room.type) + "</td><td>" + money(room.price_per_night) + "</td><td>" + esc(room.capacity) + "</td>" +
              '<td><button class="btn btn-small btn-outline" data-edit="' + esc(room.id) + '">Edit</button> ' +
              '<button class="btn btn-small btn-danger" data-delete="' + esc(room.id) + '">Remove</button></td></tr>'
            );
          })
          .join("");

        var bookingRows = bookings.length
          ? bookings
              .map(function (b) {
                return (
                  "<tr><td>#" + esc(b.id) + "</td><td>" + esc(b.guest_name) + "<br /><span class=\"muted\">" + esc(b.guest_email) + "</span></td><td>" + esc(b.room_name) + "</td>" +
                  "<td>" + esc(b.check_in) + " &rarr; " + esc(b.check_out) + "</td><td>" + money(b.total_price) + '</td><td><span class="badge ' + esc(b.status) + '">' + esc(b.status) + "</span></td>" +
                  "<td>" + (b.status === "confirmed" ? '<button class="btn btn-small btn-danger" data-cancel="' + esc(b.id) + '">Cancel</button>' : "") + "</td></tr>"
                );
              })
              .join("")
          : '<tr><td colspan="7" class="muted">No bookings yet.</td></tr>';

        app.innerHTML =
          '<div class="section-title"><h2>Admin dashboard</h2></div>' +
          '<div class="stats">' +
          '<div class="stat"><div class="muted">Rooms</div><div class="num">' + esc(stats.rooms) + "</div></div>" +
          '<div class="stat"><div class="muted">Guests</div><div class="num">' + esc(stats.guests) + "</div></div>" +
          '<div class="stat"><div class="muted">Confirmed bookings</div><div class="num">' + esc(stats.bookings) + "</div></div>" +
          '<div class="stat"><div class="muted">Revenue</div><div class="num">' + money(stats.revenue) + "</div></div>" +
          "</div>" +
          '<div class="panel"><h3>' + (editing ? "Edit room" : "Add a room") + "</h3>" +
          '<div id="roomError"></div>' +
          '<form id="roomForm">' +
          '<div class="form-grid">' +
          '<div class="form-row"><label for="fName">Name</label><input id="fName" required value="' + esc(r.name) + '" /></div>' +
          '<div class="form-row"><label for="fType">Type</label><select id="fType">' + typeOptions + "</select></div>" +
          '<div class="form-row"><label for="fPrice">Price per night</label><input type="number" id="fPrice" min="1" step="0.01" required value="' + esc(r.price_per_night) + '" /></div>' +
          '<div class="form-row"><label for="fCapacity">Capacity</label><input type="number" id="fCapacity" min="1" required value="' + esc(r.capacity) + '" /></div>' +
          "</div>" +
          '<div class="form-row"><label for="fAmenities">Amenities (comma separated)</label><input id="fAmenities" value="' + esc((r.amenities || []).join(", ")) + '" /></div>' +
          '<div class="form-row"><label for="fImage">Image URL</label><input id="fImage" value="' + esc(r.image_url) + '" /></div>' +
          '<div class="form-row"><label for="fDesc">Description</label><textarea id="fDesc" rows="3">' + esc(r.description) + "</textarea></div>" +
          '<button class="btn" type="submit">' + (editing ? "Save changes" : "Add room") + "</button> " +
          (editing ? '<button class="btn btn-outline" type="button" id="cancelEdit">Cancel edit</button>' : "") +
          "</form></div>" +
          '<div class="panel"><h3>Rooms</h3><div class="table-wrap"><table><thead><tr><th>Name</th><th>Type</th><th>Price</th><th>Capacity</th><th></th></tr></thead><tbody>' + roomRows + "</tbody></table></div></div>" +
          '<div class="panel"><h3>All bookings</h3><div class="table-wrap"><table><thead><tr><th>ID</th><th>Guest</th><th>Room</th><th>Dates</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>' + bookingRows + "</tbody></table></div></div>";

        document.getElementById("roomForm").addEventListener("submit", function (e) {
          e.preventDefault();
          var body = {
            name: document.getElementById("fName").value,
            type: document.getElementById("fType").value,
            price_per_night: Number(document.getElementById("fPrice").value),
            capacity: Number(document.getElementById("fCapacity").value),
            amenities: document.getElementById("fAmenities").value
              .split(",")
              .map(function (a) {
                return a.trim();
              })
              .filter(Boolean),
            image_url: document.getElementById("fImage").value,
            description: document.getElementById("fDesc").value
          };
          var path = state.editingRoom ? "/admin/rooms/" + state.editingRoom : "/admin/rooms";
          api(path, { method: state.editingRoom ? "PUT" : "POST", body: body })
            .then(function () {
              toast(state.editingRoom ? "Room updated." : "Room added.", "success");
              state.editingRoom = null;
              renderAdmin();
            })
            .catch(function (err) {
              document.getElementById("roomError").innerHTML = '<div class="error-box">' + esc(err.message) + "</div>";
            });
        });

        var cancelEdit = document.getElementById("cancelEdit");
        if (cancelEdit) {
          cancelEdit.addEventListener("click", function () {
            state.editingRoom = null;
            renderAdmin();
          });
        }

        var editBtns = app.querySelectorAll("[data-edit]");
        for (var i = 0; i < editBtns.length; i++) {
          editBtns[i].addEventListener("click", function (e) {
            state.editingRoom = Number(e.target.getAttribute("data-edit"));
            renderAdmin();
            window.scrollTo({ top: 0, behavior: "smooth" });
          });
        }

        var delBtns = app.querySelectorAll("[data-delete]");
        for (var j = 0; j < delBtns.length; j++) {
          delBtns[j].addEventListener("click", function (e) {
            if (!window.confirm("Remove this room from the website?")) return;
            api("/admin/rooms/" + encodeURIComponent(e.target.getAttribute("data-delete")), { method: "DELETE" })
              .then(function () {
                toast("Room removed.", "success");
                renderAdmin();
              })
              .catch(function (err) {
                toast(err.message, "error");
              });
          });
        }

        var cancelBtns = app.querySelectorAll("[data-cancel]");
        for (var k = 0; k < cancelBtns.length; k++) {
          cancelBtns[k].addEventListener("click", function (e) {
            if (!window.confirm("Cancel this booking?")) return;
            api("/bookings/" + encodeURIComponent(e.target.getAttribute("data-cancel")), { method: "DELETE" })
              .then(function () {
                toast("Booking cancelled.", "success");
                renderAdmin();
              })
              .catch(function (err) {
                toast(err.message, "error");
              });
          });
        }
      })
      .catch(showError);
  }

  /* ---------------- Router ---------------- */

  function router() {
    renderNav();
    var hash = location.hash || "#/";
    var path = hash.replace(/^#/, "") || "/";
    window.scrollTo(0, 0);

    var roomMatch = path.match(/^\/room\/(\d+)$/);
    if (path === "/") return renderHome();
    if (roomMatch) return renderRoom(roomMatch[1]);
    if (path === "/login") return renderLogin();
    if (path === "/register") return renderRegister();
    if (path === "/bookings") return renderBookings();
    if (path === "/admin") return renderAdmin();

    app.innerHTML = '<div class="empty"><h2>Page not found</h2><a class="btn btn-secondary" href="#/">Go home</a></div>';
  }

  window.addEventListener("hashchange", router);
  router();
})();
