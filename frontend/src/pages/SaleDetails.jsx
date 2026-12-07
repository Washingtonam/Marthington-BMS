import React, { useEffect, useState, useRef } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import request from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { formatCurrency } from "../utils/formatters.js";
import { buildCustomerFollowUpMessage, buildTransactionWhatsAppMessage, openWhatsAppMessage } from "../utils/whatsappMessages.js";
import { getSalePaymentBreakdown, PAYMENT_METHOD_LABELS } from "../utils/salePayments.js";
import "../styles/receipt.css";

const Divider = () => <div className="receipt-divider" style={{ borderTop: "2px dashed #000", margin: "8px 0" }} />;

const toDateTimeLocal = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const SaleDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useAuth();
  const user = auth?.user;
  const receiptRef = useRef();
  const autoPrintStartedRef = useRef(false);

  const [sale, setSale] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState({ type: "", text: "" });
  const [isGenerating, setIsGenerating] = useState(false);
  const [scheduleDrafts, setScheduleDrafts] = useState({});
  const [savingScheduleIndex, setSavingScheduleIndex] = useState(null);

  // =====================================
  // DATA FETCHING
  // =====================================
  useEffect(() => {
    const fetchSaleData = async () => {
      autoPrintStartedRef.current = false;
      try {
        setLoading(true);
        const data = await request(`/sales/${id}`);
        setSale(data);
        setScheduleDrafts(Object.fromEntries((data.items || [])
          .map((item, index) => item.itemType === "service"
            ? [index, toDateTimeLocal(item.serviceStartedAt || data.createdAt)]
            : null)
          .filter(Boolean)));

        // Auto-trigger WhatsApp if coming from a fresh sale
        if (location.state?.autoSend && location.state?.phone) {
          setTimeout(() => {
            sendWhatsApp(data, location.state.phone);
          }, 1000);
        }
      } catch (err) {
        setStatusMsg({ 
          type: "error", 
          text: err.message || "Could not retrieve receipt data." 
        });
      } finally {
        setLoading(false);
      }
    };

    fetchSaleData();
  }, [id, location.state]);

  // =====================================
  // ACTIONS
  // =====================================

  const getReceiptLink = (receiptId) => `${window.location.origin}/r/${receiptId}`;

  const sendWhatsApp = (saleData, phone, messageType = "summary") => {
    const recipient = phone || saleData.customerPhone || window.prompt("Enter customer WhatsApp number");
    if (!recipient) return;

    const message = messageType === "follow-up"
      ? buildCustomerFollowUpMessage({
        record: saleData,
        businessName: saleData.business?.name,
        customerName: saleData.customerName
      })
      : buildTransactionWhatsAppMessage({
        record: saleData,
        businessName: saleData.business?.name,
        customerName: saleData.customerName,
        receiptUrl: getReceiptLink(saleData.receiptId)
      });

    if (!openWhatsAppMessage(recipient, message)) {
      setStatusMsg({ type: "error", text: "Could not open WhatsApp. Check the phone number and allow pop-ups, then try again." });
    }
  };

  const handleCopyLink = () => {
    const link = getReceiptLink(sale.receiptId);
    navigator.clipboard.writeText(link);
    setStatusMsg({ type: "success", text: "Link copied to clipboard!" });
    setTimeout(() => setStatusMsg({ type: "", text: "" }), 3000);
  };

  const saveServiceStart = async (itemIndex) => {
    const inputValue = scheduleDrafts[itemIndex];
    setSavingScheduleIndex(itemIndex);
    setStatusMsg({ type: "", text: "" });
    try {
      const result = await request(`/sales/${id}/service-schedule/${itemIndex}`, {
        method: "PATCH",
        body: JSON.stringify({ serviceStartedAt: inputValue ? new Date(inputValue).toISOString() : null })
      });
      setSale((current) => ({ ...current, items: result.sale.items }));
      setScheduleDrafts((current) => ({
        ...current,
        [itemIndex]: toDateTimeLocal(result.sale.items[itemIndex].serviceStartedAt)
      }));
      setStatusMsg({ type: "success", text: "Service start time and calculated end time updated." });
    } catch (error) {
      setStatusMsg({ type: "error", text: error.message || "Could not update the service schedule." });
    } finally {
      setSavingScheduleIndex(null);
    }
  };

  const handleDownloadImage = async () => {
    try {
      setIsGenerating(true);
      const element = receiptRef.current;
      if (!element) return;

      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(element, {
        scale: 3, // High quality but balanced file size
        useCORS: true,
        backgroundColor: "#ffffff",
      });

      const image = canvas.toDataURL("image/jpeg", 0.9);
      const link = document.createElement("a");
      link.href = image;
      link.download = `Receipt-${sale.receiptId}.jpg`;
      link.click();
    } catch (err) {
      setStatusMsg({ type: "error", text: "Image generation failed." });
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrint = () => {
    const content = receiptRef.current?.innerHTML;
    const printWindow = window.open("", "_blank", "width=800,height=900");
    if (!printWindow) {
      setStatusMsg({ type: "error", text: "Allow pop-ups to print or save this receipt." });
      return;
    }
    
    // Collect all active styles
    let styles = "";
    for (const sheet of document.styleSheets) {
      try {
        for (const rule of sheet.cssRules) styles += rule.cssText;
      } catch (e) { /* Cross-origin styles skip */ }
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>Print Receipt - ${sale.receiptId}</title>
          <style>
            ${styles}
            /* Global Force-Bold for Thermal Hardware Compatibility */
            .receipt,
            .receipt *,
            .receipt span,
            .receipt strong,
            .receipt h1,
            .receipt h4,
            .receipt p {
              font-weight: 700 !important;
              color: #000000 !important;
              opacity: 1 !important;
              text-shadow: none !important;
              background: transparent !important;
              -webkit-font-smoothing: antialiased !important;
              -moz-osx-font-smoothing: grayscale !important;
              text-rendering: optimizeLegibility !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .receipt .text-gray-500,
            .receipt .text-gray-700,
            .receipt .text-gray-900,
            .receipt .opacity-80,
            .receipt .opacity-50 {
              color: #000000 !important;
              opacity: 1 !important;
            }
            body { background: #f3f4f6; padding: 20px; font-family: system-ui, sans-serif; }
            .print-wrap { display: flex; flex-direction: column; align-items: center; }
            .receipt { background: white; width: 100%; max-width: 400px; margin: 0 auto; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); }
            @media print {
              body { background: white; padding: 0; }
              .receipt { width: 80mm; max-width: 80mm; box-shadow: none; border: none; }
              @page { size: 80mm auto; margin: 0; }
              .no-print { display: none; }
              .receipt-divider { border-top: 2px dashed #000000 !important; margin: 10px 0 !important; }
            }
          </style>
        </head>
        <body>
          <div class="print-wrap">
            <div class="receipt">${content}</div>
          </div>
          <script>
            window.onload = () => {
              window.print();
              setTimeout(() => window.close(), 500);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  useEffect(() => {
    if (!sale || !location.state?.autoPrint || autoPrintStartedRef.current) return undefined;
    autoPrintStartedRef.current = true;
    const frame = requestAnimationFrame(handlePrint);
    return () => cancelAnimationFrame(frame);
  }, [location.state, sale]);

  // =====================================
  // RENDER HELPERS
  // =====================================

  if (loading) return (
    <div className="min-h-screen flex flex-col items-center justify-center space-y-4">
      <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      <p className="text-gray-500 font-bold">Fetching receipt...</p>
    </div>
  );

  if (!sale) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center p-8 bg-white rounded-3xl shadow-sm">
        <p className="text-red-500 font-bold text-xl">Receipt not found</p>
        <button onClick={() => navigate("/app/sales")} className="mt-4 text-blue-600 underline font-bold">Return to Sales</button>
      </div>
    </div>
  );

  const business = sale.business || {};
  const theme = business.receiptTheme || "modern";
  const receiptBranding = business.brandSettings || {};
  const showLogo = receiptBranding.showLogo !== false;
  const showBusinessAddress = receiptBranding.showBusinessAddress !== false;
  const showPhone = receiptBranding.showPhone !== false;
  const showEmail = receiptBranding.showEmail !== false;
  const sellerTitle = sale.createdBy?.role === "owner"
    ? "Owner"
    : sale.createdBy?.role === "manager"
      ? "Manager"
      : "Staff";

  return (
    <section className="min-h-screen bg-gray-50 py-8 px-4 font-bold">
      <div className="max-w-6xl mx-auto grid grid-cols-1 xl:grid-cols-[1fr_350px] gap-8">
        
        {/* LEFT: RECEIPT PREVIEW */}
        <div className="flex flex-col items-center">
          <div 
            ref={receiptRef} 
            className={`receipt receipt-${theme} shadow-2xl rounded-xl overflow-hidden p-4 font-bold text-black`}
            style={{ color: "#000000" }}
          >
            {/* LOGO & WATERMARK */}
            {(showLogo && business.logo) || receiptBranding.watermarkText ? (
              <div className="receipt-watermark">
                {showLogo && business.logo && (
                  <img src={business.logo} alt="" crossOrigin="anonymous" />
                )}
                {receiptBranding.watermarkText && (
                  <span>{receiptBranding.watermarkText}</span>
                )}
              </div>
            ) : null}
            {showLogo && business.logo && (
                <div className="receipt-logo">
                  <img src={business.logo} alt="Business Logo" crossOrigin="anonymous" />
                </div>
            )}

            <div className="receipt-business text-center font-bold">
              <h1 className="text-2xl font-black uppercase tracking-wide text-black">{business.name}</h1>
              {showBusinessAddress && business.address && <p className="text-sm font-bold text-black">{business.address}</p>}
              {showPhone && business.phone && <p className="text-sm font-bold text-black">Tel: {business.phone}</p>}
              {showEmail && business.email && <p className="text-sm font-bold text-black">{business.email}</p>}
            </div>

            <Divider />

            <div className="receipt-meta text-black">
              <div className="receipt-row">
                <span className="receipt-row-label">Receipt ID</span>
                <strong className="receipt-row-value font-mono text-right">#{sale.receiptId}</strong>
              </div>
              <div className="receipt-row">
                <span className="receipt-row-label">Date</span>
                <strong className="receipt-row-value font-mono text-right">{new Date(sale.createdAt).toLocaleString()}</strong>
              </div>
              <div className="receipt-row">
                <span className="receipt-row-label">Sold by</span>
                <strong className="receipt-row-value font-mono text-right">{sellerTitle}</strong>
              </div>
              {sale.branch?.name && (
                <div className="receipt-row">
                  <span className="receipt-row-label">Branch</span>
                  <strong className="receipt-row-value font-mono text-right">{sale.branch.name}</strong>
                </div>
              )}
              {sale.customerName && (
                <div className="receipt-row">
                  <span className="receipt-row-label">Customer</span>
                  <strong className="receipt-row-value font-mono text-right">{sale.customerName}</strong>
                </div>
              )}
            </div>

            <Divider />

            <div className="receipt-items py-2 text-black">
              {sale.items?.map((item, idx) => (
                <div key={idx} className="receipt-item mb-3">
                  <div className="receipt-item-details">
                    <h4 className="text-base font-black text-black">{item.name}</h4>
                    <p className="receipt-item-meta font-mono text-sm text-black">{item.quantity} × {formatCurrency(item.sellingPrice)}</p>
                    {item.serialNumber && <p className="text-xs font-semibold text-black">Serial number: {item.serialNumber}</p>}
                    {item.note && <p className="text-xs font-semibold text-black">Note: {item.note}</p>}
                    {item.itemType === "service" && item.serviceStartedAt && (
                      <p className="text-xs font-semibold text-black">
                        Service: {new Date(item.serviceStartedAt).toLocaleString()}
                        {item.serviceEndsAt ? ` – ${new Date(item.serviceEndsAt).toLocaleString()}` : ""}
                      </p>
                    )}
                  </div>
                  <strong className="receipt-item-total text-base font-black text-black">{formatCurrency(item.quantity * item.sellingPrice)}</strong>
                </div>
              ))}
            </div>

            <Divider />

            <div className="receipt-total py-2 my-3 text-black">
              <span className="total-label text-base font-semibold uppercase tracking-[0.18em]">TOTAL</span>
              <strong className="total-value text-2xl font-black text-black">{formatCurrency(sale.totalAmount)}</strong>
            </div>

            <div className="space-y-1 py-2 text-sm text-black">
              <p className="font-bold">Payment breakdown</p>
              {getSalePaymentBreakdown(sale).map((payment, index) => (
                <div key={`${payment.method}-${index}`} className="flex justify-between gap-3">
                  <span>{PAYMENT_METHOD_LABELS[payment.method] || payment.method}</span>
                  <span className="text-right">{formatCurrency(payment.amount)}{payment.reference ? ` · Ref: ${payment.reference}` : ""}</span>
                </div>
              ))}
            </div>

            {sale.notes && (
              <>
                <Divider />
                <div className="receipt-notes text-sm text-black">
                  <h4 className="font-black text-black">Notes</h4>
                  <p className="font-semibold">{sale.notes}</p>
                </div>
              </>
            )}

            <Divider />

            <div className="receipt-footer text-center space-y-1 text-black">
              <p className="receipt-footer-note text-[10px] tracking-widest uppercase font-semibold font-sans">Thank you for your patronage!</p>
              {business.receiptFooter && <p className="receipt-footer-note text-[10px] tracking-widest uppercase font-semibold font-sans">{business.receiptFooter}</p>}
              <p className="receipt-footer-signature text-[10px] tracking-widest uppercase font-semibold font-sans">Powered by Marthington BMS</p>
            </div>
          </div>
        </div>

        {/* RIGHT: ACTION PANEL */}
        <div className="space-y-4">
          {sale.items?.some((item) => item.itemType !== "service" && (item.supplierName || item.supplier?.name)) && (
            <div className="rounded-3xl border border-emerald-100 bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.24em] text-emerald-600">Procurement</p>
                  <h2 className="mt-1 text-lg font-extrabold text-slate-900">Item suppliers</h2>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  Read only
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-500">
                Supplier information is captured automatically and preserved on this transaction.
              </p>
              <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/70">
                {sale.items.map((item, itemIndex) => {
                  if (item.itemType === "service") return null;
                  const supplierName = item.supplierName || item.supplier?.name;
                  return (
                    <div key={`${item.name}-${itemIndex}`} className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{item.name}</p>
                        <p className="mt-0.5 text-xs text-slate-500">Qty {item.quantity}</p>
                      </div>
                      {item.supplier?._id ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/app/suppliers/${item.supplier._id}`)}
                          className="max-w-[140px] truncate rounded-full bg-emerald-50 px-2.5 py-1 text-right text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                        >
                          {supplierName}
                        </button>
                      ) : (
                        <span className="max-w-[140px] truncate text-right text-xs font-semibold text-slate-400">
                          {supplierName || "Supplier not assigned"}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {sale.items?.some((item) => item.itemType === "service") && (
            <div className="rounded-3xl border border-indigo-100 bg-white p-6 shadow-xl">
              <h2 className="text-lg font-extrabold text-slate-900">Service schedule</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Set or backdate when each service started. The end time is recalculated from its saved duration.</p>
              <div className="mt-4 space-y-4">
                {sale.items.map((item, itemIndex) => item.itemType === "service" ? (
                  <div key={`${item.name}-${itemIndex}`} className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                    <p className="text-sm font-bold text-slate-900">{item.name}</p>
                    <label className="mt-3 block text-xs font-semibold text-slate-600">
                      Start date &amp; time
                      <input
                        type="datetime-local"
                        aria-label={`${item.name} service start`}
                        value={scheduleDrafts[itemIndex] || ""}
                        onChange={(event) => setScheduleDrafts((current) => ({ ...current, [itemIndex]: event.target.value }))}
                        disabled={!["owner", "super_admin"].includes(user?.role) || savingScheduleIndex !== null}
                        className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs disabled:bg-slate-100"
                      />
                    </label>
                    <p className="mt-2 text-xs text-slate-500">
                      {item.serviceEndsAt
                        ? `Calculated end: ${new Date(item.serviceEndsAt).toLocaleString()}`
                        : `Duration: ${item.duration || 0} ${item.durationUnit || "minutes"} · end time unavailable`}
                    </p>
                    {["owner", "super_admin"].includes(user?.role) && (
                      <button
                        type="button"
                        onClick={() => saveServiceStart(itemIndex)}
                        disabled={savingScheduleIndex !== null}
                        className="mt-3 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {savingScheduleIndex === itemIndex ? "Saving..." : "Save service time"}
                      </button>
                    )}
                  </div>
                ) : null)}
              </div>
            </div>
          )}
          <div className="bg-white rounded-3xl shadow-xl p-6 sticky top-8">
            <h2 className="text-xl font-bold text-gray-900 mb-1">Receipt Actions</h2>
            <p className="text-sm text-gray-500 mb-6">Manage sharing and printing for this transaction.</p>

            {statusMsg.text && (
              <div className={`mb-4 px-4 py-3 rounded-xl text-sm font-bold ${
                statusMsg.type === "error" ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"
              }`}>
                {statusMsg.text}
              </div>
            )}

            <div className="grid gap-3">
              <button 
                onClick={handlePrint}
                className="flex items-center justify-center gap-2 w-full bg-gray-900 text-white py-3.5 rounded-2xl font-bold hover:bg-black transition-all"
              >
                🖨️ Print / Save PDF
              </button>

              <button 
                onClick={handleDownloadImage}
                disabled={isGenerating}
                className="flex items-center justify-center gap-2 w-full bg-blue-600 text-white py-3.5 rounded-2xl font-bold hover:bg-blue-700 transition-all disabled:opacity-50"
              >
                {isGenerating ? "Generating..." : "🖼️ Download Image (JPG)"}
              </button>

              <button 
                onClick={() => sendWhatsApp(sale)}
                className="flex items-center justify-center gap-2 w-full bg-green-600 text-white py-3.5 rounded-2xl font-bold hover:bg-green-700 transition-all"
              >
                💬 Share receipt via WhatsApp
              </button>

              <button
                onClick={() => sendWhatsApp(sale, null, "follow-up")}
                className="flex items-center justify-center gap-2 w-full border border-green-200 bg-white text-green-700 py-3.5 rounded-2xl font-bold hover:bg-green-50 transition-all"
              >
                ✉️ Draft customer follow-up
              </button>

              <button 
                onClick={handleCopyLink}
                className="flex items-center justify-center gap-2 w-full bg-gray-100 text-gray-700 py-3.5 rounded-2xl font-bold hover:bg-gray-200 transition-all"
              >
                🔗 Copy Receipt Link
              </button>

              <div className="pt-4 mt-4 border-t border-gray-100">
                <button 
                  onClick={() => navigate("/app/sales")}
                  className="w-full text-gray-500 font-bold py-2 hover:text-gray-800 transition-colors"
                >
                  ← Back to Sales History
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SaleDetails;