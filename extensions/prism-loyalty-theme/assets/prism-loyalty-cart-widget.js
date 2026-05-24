(function () {
  var appProxyScriptId = "prism-loyalty-widget-proxy-script";
  var widgetVersion = "2026.05.14.1";

  console.info(
    "Prism loyalty theme loader loaded",
    "version=" + widgetVersion,
  );

  if (document.getElementById(appProxyScriptId)) {
    console.info(
      "Prism loyalty theme loader skipped duplicate app proxy script",
      "version=" + widgetVersion,
    );
    return;
  }

  var script = document.createElement("script");
  script.id = appProxyScriptId;
  script.src = "/apps/loyalty/widget.js?v=" + encodeURIComponent(widgetVersion);
  script.async = true;

  script.addEventListener("load", function () {
    console.info(
      "Prism loyalty app proxy widget script loaded",
      "version=" + widgetVersion,
    );
  });

  script.addEventListener("error", function () {
    console.error(
      "Prism loyalty app proxy widget script failed to load",
      "version=" + widgetVersion,
    );
  });

  document.head.appendChild(script);
})();
