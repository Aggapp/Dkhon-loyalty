(function () {
  var widgetVersion = "2026.05.20.2";
  var widgetId = "prism-loyalty-widget";
  var widgetMountedAttribute = "data-prism-loyalty-mounted";
  var observerDebounceTimer = null;
  var widgetCounter = 0;
  var loginStatusPromise = null;
  var customerLoggedIn = window.__prismLoyaltyCustomerLoggedIn === true;

  if (window.__prismLoyaltyWidgetInitialized) {
    console.info(
      "Prism loyalty widget skipped duplicate initialization",
      "version=" + widgetVersion,
    );
    return;
  }

  window.__prismLoyaltyWidgetInitialized = true;

  console.info(
    "Prism loyalty widget loaded",
    "version=" + widgetVersion,
    "liquidLoggedIn=" + String(window.__prismLoyaltyCustomerLoggedIn === true),
  );

  function checkCustomerLoginStatus() {
    if (window.__prismLoyaltyCustomerLoggedIn === true) {
      customerLoggedIn = true;
      return Promise.resolve(true);
    }

    if (loginStatusPromise) {
      return loginStatusPromise;
    }

    loginStatusPromise = fetch("/apps/loyalty/status", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
    })
      .then(function (response) {
        if (!response.ok) {
          return { loggedIn: false };
        }

        return response.json();
      })
      .then(function (payload) {
        customerLoggedIn = Boolean(payload && payload.loggedIn);
        console.info(
          "Prism loyalty login status checked",
          "version=" + widgetVersion,
          "loggedIn=" + String(customerLoggedIn),
        );

        return customerLoggedIn;
      })
      .catch(function () {
        customerLoggedIn = false;
        console.warn(
          "Prism loyalty login status check failed",
          "version=" + widgetVersion,
        );

        return false;
      });

    return loginStatusPromise;
  }

  function removeMountedWidgets() {
    document
      .querySelectorAll("[data-prism-loyalty-widget-instance]")
      .forEach(function (element) {
        element.remove();
      });

    document
      .querySelectorAll("[" + widgetMountedAttribute + "='true']")
      .forEach(function (element) {
        element.removeAttribute(widgetMountedAttribute);
      });
  }

  function setStatus(resultElement, message, type) {
    resultElement.textContent = message;
    resultElement.setAttribute("data-state", type);
  }

  function fetchJson(url, options) {
    return fetch(
      url,
      options || {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      },
    ).then(function (response) {
      return response.text().then(function (text) {
        var payload = null;

        try {
          payload = text ? JSON.parse(text) : {};
        } catch (error) {
          throw new Error("Loyalty service returned an invalid response.");
        }

        if (!payload.success) {
          throw new Error(payload.error || "Loyalty request failed.");
        }

        return payload;
      });
    });
  }

  function getCustomerName(customer) {
    var firstName = customer && customer.firstname ? customer.firstname : "";
    var lastName = customer && customer.lastname ? customer.lastname : "";
    return (firstName + " " + lastName).trim() || "Customer";
  }

  function getFirstCustomer(payload) {
    if (!payload || !payload.data || !Array.isArray(payload.data.data)) {
      return null;
    }

    return payload.data.data[0] || null;
  }

  function getLoyaltyInfo(payload) {
    if (!payload || !payload.loyalty || !Array.isArray(payload.loyalty.data)) {
      return null;
    }

    return payload.loyalty.data[0] || null;
  }

  function getAvailablePoints(payload) {
    var loyalty = getLoyaltyInfo(payload);

    if (!loyalty || typeof loyalty.balance === "undefined") {
      return 0;
    }

    return Number(loyalty.balance) || 0;
  }

  function getCartContext() {
    var cartUrl =
      (window.Shopify && window.Shopify.routes && window.Shopify.routes.root
        ? window.Shopify.routes.root
        : "/") + "cart.js";

    return fetch(cartUrl, {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
    })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("Unable to read Shopify cart.");
        }

        return response.json();
      })
      .then(function (cart) {
        var totalPrice = Number(cart.total_price);
        var subtotal = Number.isFinite(totalPrice) ? totalPrice / 100 : null;

        return {
          subtotal: subtotal,
          currency: cart.currency || "SAR",
          items: Array.isArray(cart.items)
            ? cart.items.map(function (item) {
                return {
                  quantity: item.quantity,
                  sku: item.sku,
                  title: item.title,
                  properties: item.properties || {},
                };
              })
            : [],
        };
      })
      .then(function (cartContext) {
        return cartContext;
      });
  }

  function renderSuccess(resultElement, redeemArea, availablePointsElement, payload) {
    var customer = getFirstCustomer(payload);

    if (!customer) {
      setStatus(resultElement, "No customer found for this mobile number.", "error");
      redeemArea.hidden = true;
      return;
    }

    var balance = getAvailablePoints(payload);
    var loyalty = getLoyaltyInfo(payload);
    var accumulated =
      loyalty && typeof loyalty.accumulated !== "undefined"
        ? loyalty.accumulated
        : 0;

    availablePointsElement.textContent = String(balance);
    redeemArea.hidden = false;
    resultElement.innerHTML =
      '<div class="prism-loyalty-success">' +
      '<strong>' +
      getCustomerName(customer) +
      "</strong>" +
      "<span>Points balance: " +
      balance +
      "</span>" +
      "<span>Accumulated points: " +
      accumulated +
      "</span>" +
      "</div>";
    resultElement.setAttribute("data-state", "success");
  }

  function createWidget() {
    var container = document.createElement("section");
    var instanceId = String((widgetCounter += 1));
    var mobileInputId = "prism-loyalty-mobile-" + instanceId;
    var redeemInputId = "prism-loyalty-redeem-points-" + instanceId;

    container.className = widgetId;
    container.setAttribute("data-prism-loyalty-widget-instance", "true");
    container.innerHTML =
      '<style>' +
      "." +
      widgetId +
      "{" +
      "border:1px solid #d8d8d8;" +
      "border-radius:8px;" +
      "padding:16px;" +
      "margin:16px 0;" +
      "max-width:420px;" +
      "font-family:Arial,sans-serif;" +
      "background:#fff;" +
      "color:#202223;" +
      "}" +
      "." +
      widgetId +
      " label{" +
      "display:block;" +
      "font-size:14px;" +
      "font-weight:600;" +
      "margin-bottom:8px;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-row{" +
      "display:flex;" +
      "gap:8px;" +
      "align-items:center;" +
      "}" +
      "." +
      widgetId +
      " input{" +
      "min-width:0;" +
      "flex:1;" +
      "height:40px;" +
      "border:1px solid #b5b5b5;" +
      "border-radius:6px;" +
      "padding:0 10px;" +
      "font-size:14px;" +
      "}" +
      "." +
      widgetId +
      " button{" +
      "height:40px;" +
      "border:0;" +
      "border-radius:6px;" +
      "padding:0 14px;" +
      "background:#111827;" +
      "color:#fff;" +
      "font-size:14px;" +
      "font-weight:600;" +
      "cursor:pointer;" +
      "white-space:nowrap;" +
      "}" +
      "." +
      widgetId +
      " button:disabled{" +
      "opacity:.65;" +
      "cursor:not-allowed;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-result{" +
      "margin-top:12px;" +
      "font-size:14px;" +
      "line-height:1.4;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-result[data-state='error']{" +
      "color:#b42318;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-result[data-state='success']{" +
      "color:#166534;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-points{" +
      "display:flex;" +
      "justify-content:space-between;" +
      "gap:12px;" +
      "margin:14px 0 8px;" +
      "padding:10px 12px;" +
      "border-radius:6px;" +
      "background:#f6f6f7;" +
      "font-size:14px;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-redeem{" +
      "margin-top:12px;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-redeem[hidden]{" +
      "display:none;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-success{" +
      "display:grid;" +
      "gap:4px;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-success span{" +
      "display:block;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-login{" +
      "display:grid;" +
      "gap:10px;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-login p{" +
      "margin:0;" +
      "font-size:14px;" +
      "line-height:1.4;" +
      "color:#4b5563;" +
      "}" +
      "." +
      widgetId +
      " .prism-loyalty-login a{" +
      "display:inline-flex;" +
      "align-items:center;" +
      "justify-content:center;" +
      "min-height:40px;" +
      "border-radius:6px;" +
      "padding:0 14px;" +
      "background:#111827;" +
      "color:#fff;" +
      "font-size:14px;" +
      "font-weight:600;" +
      "text-decoration:none;" +
      "width:max-content;" +
      "}" +
      "@media(max-width:480px){" +
      "." +
      widgetId +
      " .prism-loyalty-row{align-items:stretch;flex-direction:column;}" +
      "." +
      widgetId +
      " button{width:100%;}" +
      "." +
      widgetId +
      " .prism-loyalty-login a{width:100%;}" +
      "}" +
      "</style>";

    if (!customerLoggedIn) {
      var loginUrl =
        (window.Shopify && window.Shopify.routes && window.Shopify.routes.root
          ? window.Shopify.routes.root
          : "/") + "account/login";

      container.innerHTML +=
        '<div class="prism-loyalty-login">' +
        "<strong>Dkhoun Loyalty</strong>" +
        "<p>Log in to check and redeem your loyalty points.</p>" +
        '<a href="' +
        loginUrl +
        '">Log in</a>' +
        "</div>";

      console.info(
        "Prism loyalty widget rendered login prompt",
        "version=" + widgetVersion,
      );

      return container;
    }

    container.innerHTML +=
      '<div class="prism-loyalty-form">' +
      '<label for="' +
      mobileInputId +
      '">Mobile number</label>' +
      '<div class="prism-loyalty-row">' +
      '<input id="' +
      mobileInputId +
      '" type="tel" inputmode="tel" autocomplete="tel" placeholder="Enter mobile number">' +
      '<button type="button">Check Points</button>' +
      "</div>" +
      '<div class="prism-loyalty-redeem" hidden>' +
      '<div class="prism-loyalty-points"><span>Available points</span><strong>0</strong></div>' +
      '<label for="' +
      redeemInputId +
      '">Redeem points</label>' +
      '<div class="prism-loyalty-row">' +
      '<input id="' +
      redeemInputId +
      '" type="number" inputmode="numeric" min="1" step="1" placeholder="Points to redeem">' +
      '<button class="prism-loyalty-redeem-button" type="button">Redeem Points</button>' +
      "</div>" +
      "</div>" +
      "</div>" +
      '<div class="prism-loyalty-result" aria-live="polite"></div>';

    var input = container.querySelector("input");
    var redeemInput = container.querySelector("#" + redeemInputId);
    var button = container.querySelector("button");
    var redeemButton = container.querySelector(".prism-loyalty-redeem-button");
    var formArea = container.querySelector(".prism-loyalty-form");
    var redeemArea = container.querySelector(".prism-loyalty-redeem");
    var availablePointsElement = container.querySelector(
      ".prism-loyalty-points strong",
    );
    var result = container.querySelector(".prism-loyalty-result");
    var currentCustomerId = "";
    var currentAvailablePoints = 0;
    var redemptionComplete = false;

    button.addEventListener("click", function () {
      if (redemptionComplete) {
        return;
      }

      var mobile = input.value.trim();

      if (!mobile) {
        setStatus(result, "Please enter your mobile number.", "error");
        input.focus();
        return;
      }

      button.disabled = true;
      redeemButton.disabled = true;
      redeemArea.hidden = true;
      setStatus(result, "Checking points...", "loading");

      fetchJson("/apps/loyalty/customer?mobile=" + encodeURIComponent(mobile))
        .then(function (payload) {
          var customer = getFirstCustomer(payload);

          currentCustomerId =
            payload.customerId || (customer && customer.sid ? customer.sid : "");
          currentAvailablePoints = getAvailablePoints(payload);
          redemptionComplete = false;
          input.disabled = false;
          redeemInput.disabled = false;
          redeemInput.max = String(currentAvailablePoints);
          redeemInput.value = "";
          renderSuccess(result, redeemArea, availablePointsElement, payload);
        })
        .catch(function (error) {
          setStatus(
            result,
            error && error.message ? error.message : "Unable to check points.",
            "error",
          );
        })
        .finally(function () {
          button.disabled = false;
          redeemButton.disabled = false;
        });
    });

    redeemButton.addEventListener("click", function () {
      if (redemptionComplete) {
        return;
      }

      var points = Number(redeemInput.value);

      if (!currentCustomerId) {
        setStatus(result, "Please check your points first.", "error");
        return;
      }

      if (!Number.isFinite(points) || points <= 0) {
        setStatus(result, "Enter points greater than zero.", "error");
        redeemInput.focus();
        return;
      }

      if (points > currentAvailablePoints) {
        setStatus(
          result,
          "You cannot redeem more than your available points.",
          "error",
        );
        redeemInput.focus();
        return;
      }

      button.disabled = true;
      redeemButton.disabled = true;
      setStatus(result, "Preparing redemption...", "loading");

      getCartContext()
        .then(function (cart) {
          return fetchJson("/apps/loyalty/redeem", {
            method: "POST",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              customerId: currentCustomerId,
              points: points,
              cartSubtotal: cart.subtotal,
              currency: cart.currency,
              items: cart.items || [],
            }),
          });
        })
        .then(function (payload) {
          redemptionComplete = true;
          input.disabled = true;
          redeemInput.disabled = true;
          button.disabled = true;
          redeemButton.disabled = true;
          formArea.hidden = true;

          var emailVerb =
            payload.emailStatus === "sent" ? " was emailed to " : " was created for ";

          result.innerHTML =
            '<div class="prism-loyalty-success">' +
            "<strong>Redeem completed</strong>" +
            "<span>Redeemed " +
            payload.points +
            " points.</span>" +
            "<span>Coupon: " +
            payload.discountCode +
            "</span>" +
            "<span>Value: " +
            payload.currencyAmount +
            " SAR</span>" +
            "<span>Coupon " +
            emailVerb +
            (payload.customerEmail || "your Shopify account email") +
            ".</span>" +
            "<span>Valid for one month.</span>" +
            "</div>";
          result.setAttribute("data-state", "success");
          console.info(
            "Redeemed " +
              payload.points +
              " points. Coupon " +
              payload.discountCode +
              emailVerb +
              (payload.customerEmail || "your Shopify account email") +
              " for " +
              payload.currencyAmount +
              " SAR. Valid for one month.",
            "version=" + widgetVersion,
          );
        })
        .catch(function (error) {
          setStatus(
            result,
            error && error.message ? error.message : "Unable to redeem points.",
            "error",
          );
        })
        .finally(function () {
          if (!redemptionComplete) {
            button.disabled = false;
            redeemButton.disabled = false;
          }
        });
    });

    return container;
  }

  function isElementVisible(element) {
    if (!element) {
      return false;
    }

    var style = window.getComputedStyle(element);

    return style.display !== "none" && style.visibility !== "hidden";
  }

  function findMountTargets() {
    var explicitTargets = Array.prototype.slice.call(
      document.querySelectorAll("[data-prism-loyalty-widget]"),
    );

    if (explicitTargets.length) {
      console.info(
        "Prism loyalty mount targets found",
        "version=" + widgetVersion,
        "mode=app-block",
        "count=" + String(explicitTargets.length),
      );
      return explicitTargets;
    }

    var selectors = [
      "#prism-loyalty-widget-mount",
      "cart-drawer-items",
      ".ajax-cart__inner",
      ".drawer__inner",
      ".ajax-cart",
      ".ajaxcart",
      "cart-drawer",
      ".cart-drawer",
      ".cart-notification",
      ".cart-notification-wrapper",
      ".cart__footer",
      ".cart-footer",
      "cart-items",
      "form[action='/cart']",
      "form[action^='/cart']",
    ];
    var targets = [];

    selectors.forEach(function (selector) {
      document.querySelectorAll(selector).forEach(function (element) {
        if (targets.indexOf(element) === -1) {
          targets.push(element);
        }
      });
    });

    if (!targets.length && document.body) {
      targets.push(document.body);
    }

    console.info(
      "Prism loyalty mount targets found",
      "version=" + widgetVersion,
      "mode=auto",
      "count=" + String(targets.length),
    );

    return targets;
  }

  function mountWidget(target) {
    if (!target || target.getAttribute(widgetMountedAttribute) === "true") {
      console.info(
        "Prism loyalty mount skipped",
        "version=" + widgetVersion,
        target ? "reason=already-mounted" : "reason=no-target",
      );
      return;
    }

    if (
      target.parentElement &&
      target.parentElement.closest("[" + widgetMountedAttribute + "='true']")
    ) {
      console.info(
        "Prism loyalty mount skipped",
        "version=" + widgetVersion,
        "reason=parent-mounted",
      );
      return;
    }

    if (target.querySelector("[data-prism-loyalty-widget-instance]")) {
      target.setAttribute(widgetMountedAttribute, "true");
      console.info(
        "Prism loyalty mount skipped",
        "version=" + widgetVersion,
        "reason=instance-exists",
      );
      return;
    }

    target.setAttribute(widgetMountedAttribute, "true");

    target.insertAdjacentElement("afterbegin", createWidget());
    console.info(
      "Prism loyalty widget mounted",
      "version=" + widgetVersion,
      "loggedIn=" + String(customerLoggedIn),
    );
  }

  function mountWidgets() {
    var attemptedMount = false;

    findMountTargets().forEach(function (target) {
      var isExplicitAppBlock =
        target && target.hasAttribute("data-prism-loyalty-widget");

      if (
        target !== document.body &&
        !isExplicitAppBlock &&
        !isElementVisible(target)
      ) {
        console.info(
          "Prism loyalty mount skipped",
          "version=" + widgetVersion,
          "reason=hidden-target",
        );
        return;
      }

      attemptedMount = true;
      mountWidget(target);
    });

    if (!attemptedMount && document.body) {
      console.info(
        "Prism loyalty mount fallback",
        "version=" + widgetVersion,
        "reason=no-visible-target",
      );
      mountWidget(document.body);
    }
  }

  function scheduleMountWidgets() {
    if (observerDebounceTimer) {
      window.clearTimeout(observerDebounceTimer);
    }

    observerDebounceTimer = window.setTimeout(mountWidgets, 100);
  }

  function observeCartChanges() {
    if (!("MutationObserver" in window) || !document.body) {
      return;
    }

    var observer = new MutationObserver(scheduleMountWidgets);

    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class", "open", "aria-hidden", "style"],
      childList: true,
      subtree: true,
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      mountWidgets();
      observeCartChanges();
    });
  } else {
    mountWidgets();
    observeCartChanges();
  }

  checkCustomerLoginStatus().then(function (loggedIn) {
    if (loggedIn) {
      customerLoggedIn = true;
      removeMountedWidgets();
      mountWidgets();
    }
  });
})();
