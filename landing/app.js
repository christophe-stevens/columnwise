/**
 * Columnwise landing page — client-side file reader demo.
 *
 * This is the only functional piece of the page. It exists to prove, in the
 * browser's own DevTools, that Columnwise's free tools never transmit file
 * contents anywhere. There is no fetch(), no XMLHttpRequest, no
 * navigator.sendBeacon, no WebSocket — anywhere in this file. Search it if
 * you don't believe it.
 */
(function () {
  "use strict";

  var MAX_BYTES = 20 * 1024 * 1024; // 20 MB — a generous cap for an in-browser demo
  var SAMPLE_ROWS_FOR_TYPE_INFERENCE = 300;
  var PREVIEW_ROW_COUNT = 20;

  var dropzone = document.getElementById("dropzone");
  var fileInput = document.getElementById("fileInput");
  var chooseFileBtn = document.getElementById("chooseFileBtn");
  var processedBadge = document.getElementById("processedBadge");
  var errorBox = document.getElementById("demoError");
  var resultsBox = document.getElementById("demoResults");

  var statDelimiter = document.getElementById("statDelimiter");
  var statRows = document.getElementById("statRows");
  var statCols = document.getElementById("statCols");
  var statSize = document.getElementById("statSize");
  var typesTableBody = document.querySelector("#typesTable tbody");
  var previewTable = document.getElementById("previewTable");

  var tfDelimiter = document.getElementById("tfDelimiter");
  var tfKept = document.getElementById("tfKept");
  var tfQuarantined = document.getElementById("tfQuarantined");
  var quarantineSection = document.getElementById("quarantineSection");
  var quarantineTableBody = document.querySelector("#quarantineTable tbody");
  var quarantineMore = document.getElementById("quarantineMore");
  var quarantineShownNote = document.getElementById("quarantineShownNote");

  var DELIMITER_LABELS = { ",": "Comma ( , )", "\t": "Tab", ";": "Semicolon ( ; )", "|": "Pipe ( | )" };
  var TYPE_OPTIONS = [
    { value: "numeric", label: "Numeric" },
    { value: "date", label: "Date" },
    { value: "boolean", label: "Boolean" },
    { value: "string", label: "String" }
  ];
  var QUARANTINE_PREVIEW_LIMIT = 10;

  // Live state for the currently loaded file. A type override on any column
  // re-runs quarantine detection against this in-memory data — still no
  // network call, just recomputing over the string already read from disk.
  var currentHeader = [];
  var currentDataRows = [];
  var currentDelimiter = ",";
  var currentColumnTypes = [];

  typesTableBody.addEventListener("change", function (e) {
    if (!e.target.classList.contains("type-select")) return;
    var colIndex = Number(e.target.getAttribute("data-col-index"));
    currentColumnTypes[colIndex] = e.target.value;
    recomputeTransform();
  });

  chooseFileBtn.addEventListener("click", function () {
    fileInput.click();
  });

  dropzone.addEventListener("click", function (e) {
    if (e.target !== chooseFileBtn) fileInput.click();
  });

  dropzone.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener("change", function () {
    if (fileInput.files && fileInput.files[0]) {
      handleFile(fileInput.files[0]);
    }
  });

  ["dragenter", "dragover"].forEach(function (evt) {
    dropzone.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach(function (evt) {
    dropzone.addEventListener(evt, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", function (e) {
    var files = e.dataTransfer && e.dataTransfer.files;
    if (files && files[0]) handleFile(files[0]);
  });

  // Formats the full workspace opens but this lightweight page reader doesn't.
  var WORKSPACE_FORMATS = {
    ".xlsx": "Excel", ".xls": "Excel", ".xlsm": "Excel",
    ".sav": "SPSS", ".zsav": "SPSS", ".xpt": "SAS transport", ".dta": "Stata",
    ".rds": "R", ".rdata": "R", ".rda": "R"
  };

  // Lets landing-events.js feed the synthetic example file through exactly this path.
  window.columnwiseReadFile = function (file, opts) { handleFile(file, opts); };

  function handleFile(file, opts) {
    resetUI();
    var isExample = !!(opts && opts.example);

    var name = file.name || "";
    var ext = name.slice(name.lastIndexOf(".")).toLowerCase();
    if (Object.prototype.hasOwnProperty.call(WORKSPACE_FORMATS, ext)) {
      showWorkspaceHint(WORKSPACE_FORMATS[ext], ext);
      return;
    }
    if (ext !== ".csv" && ext !== ".tsv") {
      showError("Unsupported file type (" + (ext || "unknown") + "). Columnwise reads CSV, TSV, Excel, SPSS, SAS (.xpt), Stata and R files.");
      return;
    }
    if (file.size > MAX_BYTES) {
      showError(
        "That file is " + formatBytes(file.size) + ", above the " + formatBytes(MAX_BYTES) +
        " demo limit. (The full product handles much larger files — this page is just a demo.)"
      );
      return;
    }
    if (file.size === 0) {
      showError("That file is empty.");
      return;
    }

    // ---- DATA IS READ HERE, AND ONLY HERE -----------------------------
    // file.text() reads the File object's bytes straight out of the
    // browser's local file handle into an in-memory string. No network
    // stack is involved at any point in this call.
    file
      .text()
      .then(function (text) {
        // ---- ...AND FROM HERE ON, EVERYTHING STAYS IN THIS TAB --------
        // Nothing below this line ever touches fetch/XHR/WebSocket/
        // sendBeacon. Parsing, type inference and rendering are all pure,
        // synchronous JavaScript operating on the `text` string already
        // sitting in this page's memory.
        renderResults(file, text);
        processedBadge.hidden = false;
        // Format and origin only (never the name or contents): landing-events.js turns
        // this into a consent-gated GA4 event; this file itself never calls analytics.
        document.dispatchEvent(new CustomEvent("columnwise:file-read", {
          detail: { format: ext.slice(1), example: isExample }
        }));
        if (!resultsBox.hidden && resultsBox.scrollIntoView) {
          resultsBox.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      })
      .catch(function () {
        showError("Could not read that file. It may be in an unsupported encoding.");
      });
  }

  function resetUI() {
    errorBox.hidden = true;
    errorBox.textContent = "";
    resultsBox.hidden = true;
    processedBadge.hidden = true;
    typesTableBody.innerHTML = "";
    previewTable.innerHTML = "";
    quarantineSection.hidden = true;
    quarantineTableBody.innerHTML = "";
    quarantineMore.hidden = true;

    currentHeader = [];
    currentDataRows = [];
    currentColumnTypes = [];
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function showWorkspaceHint(formatName, ext) {
    // DOM nodes, not innerHTML: the extension comes from a user-chosen file name.
    errorBox.textContent = "";
    errorBox.appendChild(document.createTextNode(
      "This page previews CSV and TSV files. " + formatName + " files (" + ext +
      ") open in the full workspace, still entirely in your browser: "
    ));
    var link = document.createElement("a");
    link.href = "/app/";
    link.textContent = "open the workspace and drop it there";
    errorBox.appendChild(link);
    errorBox.appendChild(document.createTextNode("."));
    errorBox.hidden = false;
  }

  function renderResults(file, text) {
    var delimiter = detectDelimiter(text);
    var rows = parseDelimited(text, delimiter);

    // Drop a single trailing empty row caused by a final newline.
    if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
      rows.pop();
    }

    if (!rows.length) {
      showError("No rows could be parsed from that file.");
      return;
    }

    var header = rows[0];
    var dataRows = rows.slice(1);

    statDelimiter.textContent = DELIMITER_LABELS[delimiter] || delimiter;
    statRows.textContent = dataRows.length.toLocaleString();
    statCols.textContent = header.length.toLocaleString();
    statSize.textContent = formatBytes(file.size);

    currentHeader = header;
    currentDataRows = dataRows;
    currentDelimiter = delimiter;

    var detectedTypes = inferColumnTypes(header, dataRows);
    currentColumnTypes = detectedTypes.map(function (info) { return info.type; });

    renderTypesTable(header, detectedTypes);
    renderPreviewTable(header, dataRows.slice(0, PREVIEW_ROW_COUNT));
    recomputeTransform();

    resultsBox.hidden = false;
  }

  function renderTypesTable(header, detectedTypes) {
    typesTableBody.innerHTML = "";
    header.forEach(function (col, i) {
      var tr = document.createElement("tr");

      var tdName = document.createElement("td");
      tdName.textContent = col || "(unnamed column " + (i + 1) + ")";

      var tdType = document.createElement("td");
      var select = document.createElement("select");
      select.className = "type-select";
      select.setAttribute("data-col-index", String(i));
      select.setAttribute("aria-label", "Type for column " + (col || i + 1));
      TYPE_OPTIONS.forEach(function (opt) {
        var option = document.createElement("option");
        option.value = opt.value;
        option.textContent = opt.label;
        if (opt.value === currentColumnTypes[i]) option.selected = true;
        select.appendChild(option);
      });

      var hint = document.createElement("span");
      hint.className = "detected-hint";
      hint.textContent = "Detected: " + formatTypeLabel(detectedTypes[i]);

      tdType.appendChild(select);
      tdType.appendChild(hint);
      tr.appendChild(tdName);
      tr.appendChild(tdType);
      typesTableBody.appendChild(tr);
    });
  }

  // Re-checks every data row against the currently selected type for each
  // column and reports what would be quarantined — the same check a
  // downloadable rejects file / transformation spec would run.
  function recomputeTransform() {
    if (!currentHeader.length) return;

    var quarantinedRows = [];
    var keptCount = 0;

    currentDataRows.forEach(function (row, rowIndex) {
      var reasons = [];
      for (var c = 0; c < currentHeader.length; c++) {
        var raw = row[c];
        var value = raw === undefined ? "" : raw.trim();
        if (value === "") continue; // missing data is a missingness concern, not a type mismatch
        if (!valueMatchesType(value, currentColumnTypes[c])) {
          reasons.push({
            column: currentHeader[c] || "(col " + (c + 1) + ")",
            value: raw,
            expected: currentColumnTypes[c]
          });
        }
      }
      if (reasons.length) {
        quarantinedRows.push({ rowNumber: rowIndex + 2, reasons: reasons }); // +2: 1-indexed, plus header row
      } else {
        keptCount++;
      }
    });

    tfDelimiter.textContent = DELIMITER_LABELS[currentDelimiter] || currentDelimiter;
    tfKept.textContent = keptCount.toLocaleString();
    tfQuarantined.textContent = quarantinedRows.length.toLocaleString();

    renderQuarantineTable(quarantinedRows);
  }

  function renderQuarantineTable(quarantinedRows) {
    quarantineTableBody.innerHTML = "";
    var shown = quarantinedRows.slice(0, QUARANTINE_PREVIEW_LIMIT);

    shown.forEach(function (q) {
      q.reasons.forEach(function (reason, i) {
        var tr = document.createElement("tr");
        var tdRow = document.createElement("td");
        tdRow.textContent = i === 0 ? String(q.rowNumber) : "";
        var tdCol = document.createElement("td");
        tdCol.textContent = reason.column;
        var tdVal = document.createElement("td");
        tdVal.textContent = reason.value;
        var tdExp = document.createElement("td");
        tdExp.textContent = capitalize(reason.expected);
        tr.appendChild(tdRow);
        tr.appendChild(tdCol);
        tr.appendChild(tdVal);
        tr.appendChild(tdExp);
        quarantineTableBody.appendChild(tr);
      });
    });

    quarantineSection.hidden = quarantinedRows.length === 0;
    quarantineShownNote.textContent = quarantinedRows.length > QUARANTINE_PREVIEW_LIMIT
      ? "(first " + QUARANTINE_PREVIEW_LIMIT + " shown)"
      : "";

    if (quarantinedRows.length > QUARANTINE_PREVIEW_LIMIT) {
      var remaining = quarantinedRows.length - QUARANTINE_PREVIEW_LIMIT;
      quarantineMore.textContent = "+ " + remaining + " more quarantined row" + (remaining === 1 ? "" : "s") + " not shown here.";
      quarantineMore.hidden = false;
    } else {
      quarantineMore.hidden = true;
    }
  }

  function renderPreviewTable(header, rows) {
    previewTable.innerHTML = "";
    var thead = document.createElement("thead");
    var headRow = document.createElement("tr");
    header.forEach(function (col, i) {
      var th = document.createElement("th");
      th.scope = "col";
      th.textContent = col || "(col " + (i + 1) + ")";
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);

    var tbody = document.createElement("tbody");
    rows.forEach(function (row) {
      var tr = document.createElement("tr");
      for (var i = 0; i < header.length; i++) {
        var td = document.createElement("td");
        td.textContent = row[i] !== undefined ? row[i] : "";
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });

    previewTable.appendChild(thead);
    previewTable.appendChild(tbody);
  }

  // ---- Delimiter detection -------------------------------------------
  function detectDelimiter(text) {
    var sampleLines = text.split(/\r\n|\n|\r/).slice(0, 10).filter(function (l) { return l.length > 0; });
    var candidates = ["\t", ",", ";", "|"];
    var best = ",";
    var bestScore = -1;

    candidates.forEach(function (d) {
      var counts = sampleLines.map(function (line) { return countUnquoted(line, d); });
      if (!counts.length) return;
      var first = counts[0];
      if (first === 0) return;
      var consistent = counts.every(function (c) { return c === first; });
      var score = consistent ? first * 100 : first;
      if (score > bestScore) {
        bestScore = score;
        best = d;
      }
    });

    return best;
  }

  function countUnquoted(line, delimiter) {
    var count = 0;
    var inQuotes = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        count++;
      }
    }
    return count;
  }

  // ---- Minimal RFC4180-ish parser (handles quoted fields, escaped "") --
  function parseDelimited(text, delimiter) {
    var rows = [];
    var row = [];
    var field = "";
    var inQuotes = false;

    for (var i = 0; i < text.length; i++) {
      var ch = text[i];

      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
        continue;
      }

      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = "";
      } else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (ch === "\r") {
        // Swallow; \r\n handled via the following \n, bare \r treated as newline.
        if (text[i + 1] !== "\n") {
          row.push(field);
          rows.push(row);
          row = [];
          field = "";
        }
      } else {
        field += ch;
      }
    }

    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    return rows;
  }

  // ---- Type inference ---------------------------------------------------
  var BOOLEAN_VALUES = { "true": 1, "false": 1, "yes": 1, "no": 1, "y": 1, "n": 1 };
  var NUMERIC_RE = /^-?\d+(\.\d+)?$/;
  // Bare-year alternative (19|20)\d{2} lets a plain "2016" be read as a year
  // rather than falling through to the numeric check. Deliberately narrow
  // (1900-2099) to avoid mistaking arbitrary 4-digit codes for years.
  var DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$|^\d{1,2}\/\d{1,2}\/\d{2,4}$|^\d{1,2}-\d{1,2}-\d{2,4}$|^(19|20)\d{2}$/;

  // Returns one { type, confidence, empty } record per column. `type` is
  // always one of numeric/date/boolean/string — the display label and the
  // editable <select> default both derive from this.
  function inferColumnTypes(header, dataRows) {
    var sample = dataRows.slice(0, SAMPLE_ROWS_FOR_TYPE_INFERENCE);

    return header.map(function (_, colIndex) {
      var counts = { numeric: 0, date: 0, boolean: 0, string: 0 };
      var nonEmpty = 0;

      sample.forEach(function (row) {
        var raw = row[colIndex];
        if (raw === undefined) return;
        var value = raw.trim();
        if (value === "") return;
        nonEmpty++;

        if (BOOLEAN_VALUES.hasOwnProperty(value.toLowerCase())) {
          counts.boolean++;
        } else if (DATE_RE.test(value) && !isNaN(Date.parse(value))) {
          counts.date++;
        } else if (NUMERIC_RE.test(value)) {
          counts.numeric++;
        } else {
          counts.string++;
        }
      });

      if (nonEmpty === 0) return { type: "string", confidence: null, empty: true };

      var winner = "string";
      var winnerCount = counts.string;
      ["numeric", "date", "boolean"].forEach(function (type) {
        if (counts[type] > winnerCount) {
          winner = type;
          winnerCount = counts[type];
        }
      });

      var confidence = Math.round((winnerCount / nonEmpty) * 100);
      return { type: winner, confidence: confidence, empty: false };
    });
  }

  function formatTypeLabel(info) {
    var label = capitalize(info.type);
    if (info.empty) return label + " (empty column)";
    return info.confidence >= 90 ? label : label + " (~" + info.confidence + "% match)";
  }

  // Same predicates used for inference, applied to a single value against a
  // user-chosen (or detected) type. Empty values are handled by the caller —
  // missingness is not a type mismatch.
  function valueMatchesType(value, type) {
    if (type === "boolean") return BOOLEAN_VALUES.hasOwnProperty(value.toLowerCase());
    if (type === "date") return DATE_RE.test(value) && !isNaN(Date.parse(value));
    if (type === "numeric") return NUMERIC_RE.test(value);
    return true; // string accepts any value
  }

  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ---- Utilities ----------------------------------------------------------
  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    var units = ["KB", "MB", "GB"];
    var value = bytes / 1024;
    var i = 0;
    while (value >= 1024 && i < units.length - 1) {
      value /= 1024;
      i++;
    }
    return value.toFixed(1) + " " + units[i];
  }
})();
