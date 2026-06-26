import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import { useState, useMemo, useCallback } from "react";
import { 
  RotateCcw, 
  Printer, 
  FileText, 
  Package, 
  DollarSign, 
  Calendar,
  User,
  Receipt,
  X,
  CheckCircle,
  AlertCircle
} from "lucide-react";

interface SaleInvoice {
  id: string;
  invoice_number: string;
  date: string;
  created_at: string;
  total_amount: number;
  payment_method: string;
  status: string;
  items: SaleItem[];
  cashier?: {
    name: string;
  };
  customer_name?: string;
  phone?: string;
  paid_amount?: number;
}

interface SaleItem {
  id: string;
  product_id: string;
  product_name?: string;
  quantity: number;
  total_price: number;
  unit_price: number;
  returned_quantity: number;
  product?: {
    name: string;
    barcode: string;
    category?: {
      name: string;
      color: string;
    };
  };
}

interface ReturnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedInvoice: SaleInvoice | null;
  returnItems: { [key: string]: number };
  setReturnItems: (items: { [key: string]: number }) => void;
  handleReturnItems: () => Promise<void>;
  isLoading: boolean;
  getPaymentMethodName: (method: string) => string;
  currentUser?: {
    name: string;
  };
}

interface ReturnResponse {
  success: boolean;
  message: string;
  data?: {
    return_id: string;
    new_invoice_total: number;
    returned_items: Array<{
      item_id: string;
      returned_quantity: number;
      refund_amount: number;
    }>;
  };
  error?: string;
}

const ReturnDialog = ({
  open,
  onOpenChange,
  selectedInvoice,
  returnItems,
  setReturnItems,
  handleReturnItems,
  isLoading,
  getPaymentMethodName,
  currentUser
}: ReturnDialogProps) => {
  const [returnResponse, setReturnResponse] = useState<ReturnResponse | null>(null);

  // استخدام useMemo لحساب الإجمالي بعد الاسترجاع
  const totalAfterReturn = useMemo(() => {
    if (!selectedInvoice) return 0;
    
    let total = selectedInvoice.total_amount;
    
    selectedInvoice.items.forEach(item => {
      const returnQty = returnItems[item.id] || 0;
      total -= returnQty * item.unit_price;
    });
    
    return Math.max(0, total);
  }, [selectedInvoice, returnItems]);

  // استخدام useCallback لمنع إعادة إنشاء الدالة
  const onConfirmReturn = useCallback(async (shouldPrint: boolean) => {
    try {
      console.log("بيانات الاسترجاع المُرسلة:", {
        invoice_id: selectedInvoice?.id,
        returnItems,
        print: shouldPrint
      });

      // إعادة تعيين response السابقة
      setReturnResponse(null);

      // تنفيذ عملية الاسترجاع
      await handleReturnItems();

      // محاكاة response ناجحة
      const mockResponse: ReturnResponse = {
        success: true,
        message: "تم استرجاع المنتجات بنجاح",
        data: {
          return_id: `RET-${Date.now()}`,
          new_invoice_total: totalAfterReturn,
          returned_items: Object.entries(returnItems)
            .filter(([_, qty]) => qty > 0)
            .map(([itemId, qty]) => {
              const item = selectedInvoice?.items.find(i => i.id === itemId);
              return {
                item_id: itemId,
                returned_quantity: qty,
                refund_amount: qty * (item?.unit_price || 0)
              };
            })
        }
      };

      setReturnResponse(mockResponse);

      // إذا طلب المستخدم الطباعة وكانت العملية ناجحة
      if (shouldPrint && selectedInvoice && mockResponse.success) {
        setTimeout(() => {
          generateInvoicePDF({
            ...selectedInvoice,
            hasReturns: Object.values(returnItems).some(qty => qty > 0),
            total_amount: mockResponse.data?.new_invoice_total || totalAfterReturn
          });
        }, 500);
      }

    } catch (error) {
      console.error("خطأ في عملية الاسترجاع:", error);
      
      const errorResponse: ReturnResponse = {
        success: false,
        message: "فشل في عملية الاسترجاع",
        error: error instanceof Error ? error.message : "خطأ غير معروف"
      };
      
      setReturnResponse(errorResponse);
    }
  }, [selectedInvoice, returnItems, handleReturnItems, totalAfterReturn]);

  const getPaymentMethodDetails = useCallback((method: string) => {
    switch (method) {
      case "cash":
        return { text: "نقدي", color: "text-green-600", bgColor: "bg-green-100 dark:bg-green-900" };
      case "card":
        return { text: "بطاقة ائتمان", color: "text-blue-600", bgColor: "bg-blue-100 dark:bg-blue-900" };
      case "bank_transfer":
        return { text: "تحويل بنكي", color: "text-purple-600", bgColor: "bg-purple-100 dark:bg-purple-900" };
      default:
        return { text: method, color: "text-gray-600", bgColor: "bg-gray-100 dark:bg-gray-900" };
    }
  }, []);

  const generateInvoicePDF = async (invoiceData: any) => {
    try {
      if (!invoiceData || !invoiceData.items || !Array.isArray(invoiceData.items)) {
        console.error("خطأ: بيانات الفاتورة غير صالحة أو غير مكتملة", invoiceData);
        alert("خطأ: بيانات الفاتورة غير صالحة. يرجى التأكد من اختيار فاتورة صحيحة والمحاولة مرة أخرى.");
        return;
      }

      const safeData = JSON.parse(JSON.stringify(invoiceData));
      const paidAmount = safeData.paid_amount || safeData.total_amount || 0;
      
      const filteredItems = safeData.items.filter((item: any) => {
        const returnQty = returnItems[item.id] || item.returned_quantity || 0;
        const quantity = item.quantity - returnQty;
        return quantity > 0;
      }).map((item: any) => ({
        ...item,
        quantity: item.quantity - (returnItems[item.id] || item.returned_quantity || 0)
      }));

      const itemsTotal = filteredItems.reduce(
        (sum: number, item: any) => {
          return sum + Number(item.unit_price) * item.quantity;
        },
        0
      );
      
      const formattedDate = safeData.date
        ? new Date(safeData.date).toLocaleDateString("en-CA")
        : new Date().toLocaleDateString("en-CA");
      const formattedTime = safeData.created_at
        ? new Date(safeData.created_at).toLocaleTimeString("en-EG", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : new Date().toLocaleTimeString("en-EG", { hour: "2-digit", minute: "2-digit" });
      const paymentMethodDetails = getPaymentMethodDetails(safeData.payment_method || "cash");

      const printWindow = window.open("", "_blank");
      if (!printWindow) {
        console.error("فشل فتح نافذة الطباعة: من المحتمل أن تكون النوافذ المنبثقة محظورة");
        alert("فشل فتح نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع في إعدادات المتصفح والمحاولة مرة أخرى.");
        return;
      }

      const printContent = `
        <html dir="rtl">
        <head>
          <title>فاتورة ${safeData.invoice_number || "غير معروف"}</title>
          <meta charset="UTF-8">
          <script src="/libs/JsBarcode.all.min.js"></script>
          <style>
            * { 
              font-family: 'Courier New', monospace; 
              margin: 0; 
              padding: 0; 
              box-sizing: border-box;   
            }
            body { 
              width: 80mm; 
              margin: 0 auto; 
              padding: 2mm; 
              color: #000; 
              font-size: 12px; 
              line-height: 1.3; 
              background: #fff;
            }

            .header { 
              text-align: center; 
              margin-bottom: 5px; 
              padding-bottom: 5px; 
              border-bottom: 1px dashed #000; 
            }
            .store-name { font-size: 16px; font-weight: bold; letter-spacing: 1px; }
            .invoice-title { font-size: 14px; margin: 3px 0; }
            .invoice-number { font-size: 13px; font-weight: bold; background: #f0f0f0; padding: 2px 5px; display: inline-block; border-radius: 3px; }

            .info { margin: 8px 0; }
            .info-row { display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 11px; }
            .info-label { font-weight: bold; min-width: 60px; }

            table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 11px; }
            th, td { padding: 4px 2px; text-align: right; border-bottom: 1px solid #ddd; }
            th { font-weight: bold; border-bottom: 2px solid #000; }
            .total-row { font-weight: bold; border-top: 2px solid #000; }

            .status-badge { display: inline-block; padding: 2px 5px; border-radius: 3px; font-size: 10px; font-weight: bold; }
            .paid { background: #e6f7e6; color: #0a5c0a; }

            .method-badge { display: inline-block; padding: 2px 5px; border-radius: 3px; background: #f0f0f0; font-size: 10px; }

            .totals-box { border: 1px solid #000; padding: 8px; margin-top: 8px; font-size: 12px; }
            .total-item { display: flex; justify-content: space-between; margin-bottom: 4px; }
            .total-value { font-weight: bold; }

            .footer { margin-top: 10px; text-align: center; font-size: 10px; color: #666; border-top: 1px dashed #aaa; padding-top: 5px; }

            .barcode-container { 
              text-align: center; 
              margin: 8px 0; 
            }
            .barcode-container img,
            .barcode-container canvas {
              max-width: 250px;
              height: auto;
            }
            .barcode-label { font-size: 10px; margin-top: 2px; }

            .return-info {
              background: #fff3cd;
              border: 1px solid #ffeaa7;
              border-radius: 4px;
              padding: 5px;
              margin: 5px 0;
              font-size: 10px;
            }

            @media print {
              @page {
                size: auto;  
                margin: 0mm auto;
              }
              body { 
                width: 80mm; 
                margin: 0 auto; 
                padding: 2mm; 
              }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="store-name">حلواني الحسن والحسين</div>
            <div class="invoice-title">فاتورة مبيعات ${safeData.hasReturns ? '(بعد الاسترجاع)' : ''}</div>
          </div>
        
          ${safeData.hasReturns ? `
            <div class="return-info">
              <strong>ملاحظة:</strong> هذه الفاتورة تحتوي على مرتجعات
            </div>
          ` : ''}

          <div class="info">
            <div class="info-row"><span class="info-label">التاريخ:</span><span>${formattedDate} ${formattedTime}</span></div>
            <div class="info-row"><span class="info-label">البائع:</span><span>${safeData.cashier?.name || currentUser?.name || "غير معروف"}</span></div>
            ${
              safeData.customer_name
                ? `<div class="info-row"><span class="info-label">العميل:</span><span>${safeData.customer_name}</span></div>`
                : ""
            }
            ${
              safeData.phone
                ? `<div class="info-row"><span class="info-label">رقم الهاتف:</span><span>${safeData.phone}</span></div>`
                : ""
            }
            <div class="info-row"><span class="info-label">حالة الدفع:</span><span class="status-badge paid">مدفوعة</span></div>
            <div class="info-row"><span class="info-label">طريقة الدفع:</span><span class="method-badge">${paymentMethodDetails.text}</span></div>
          </div>
          <table>
            <thead><tr><th style="width: 5%">#</th><th style="width: 40%">المنتج</th><th style="width: 20%">السعر</th><th style="width: 15%">الكمية</th><th style="width: 20%">الإجمالي</th></tr></thead>
            <tbody>
              ${filteredItems
                .map(
                  (item: any, index: number) => {
                    const totalPrice = Number(item.unit_price) * item.quantity;
                    return `
                    <tr>
                      <td>${index + 1}</td>
                      <td>${item.name || item.product_name || "منتج غير معروف"}</td>
                      <td>${Number(item.unit_price).toFixed(2)}</td>
                      <td style="text-align: center;">${item.quantity}</td>
                      <td>${totalPrice.toFixed(2)}</td>
                    </tr>
                  `;
                  }
                )
                .join("")}
              <tr class="total-row"><td colspan="2">المجموع</td><td colspan="3" style="text-align: left;">${itemsTotal.toFixed(2)} ج.م</td></tr>
            </tbody>
          </table>
          <div class="totals-box">
            <div class="total-item"><span>المجموع:</span><span class="total-value">${itemsTotal.toFixed(2)} ج.م</span></div>
            <div class="total-item"><span>المدفوع:</span><span class="total-value">${Number(paidAmount).toFixed(2)} ج.م</span></div>
          </div>
          
          <div class="barcode-container">
             <canvas id="barcode"></canvas>
             <div class="barcode-label">${safeData.invoice_number || "غير معروف"}</div>
          </div>
          <div class="footer">
            <div>شكراً لزيارتكم - نتمنى لكم يومًا سعيدًا</div>
            <div>هاتف: 01024456408 | ${new Date().getFullYear()} ©</div>
          </div>
          <script>
            try {
              JsBarcode("#barcode", "${safeData.invoice_number || 'غير معروف'}", {
                format: "CODE128",
                width: 2,
                height: 30,
                displayValue: false,
                margin: 5
              });
              setTimeout(function() {
                window.print();
                setTimeout(function() {
                  window.close();
                }, 500);
              }, 500);
            } catch (e) {
              console.error("خطأ أثناء إنشاء الباركود أو الطباعة:", e);
              window.close();
            }
          </script>
        </body>
        </html>
      `;

      printWindow.document.write(printContent);
      printWindow.document.close();

      setTimeout(() => {
        if (!printWindow.closed) {
          printWindow.close();
        }
      }, 1000);
    } catch (error) {
      console.error("خطأ في إنشاء نافذة الطباعة:", error);
      alert("حدث خطأ أثناء محاولة الطباعة: " + (error instanceof Error ? error.message : "خطأ غير معروف"));
    }
  };

  // إعادة تعيين الحالة عند إغلاق الدايالوج
  const handleDialogClose = (isOpen: boolean) => {
    if (!isOpen) {
      setReturnResponse(null);
    }
    onOpenChange(isOpen);
  };

  // حساب إجمالي الكمية المسترجعة
  const totalReturnedQuantity = useMemo(() => {
    return Object.values(returnItems).reduce((sum, qty) => sum + qty, 0);
  }, [returnItems]);

  // حساب إجمالي المبلغ المسترجع
  const totalRefundAmount = useMemo(() => {
    if (!selectedInvoice) return 0;
    
    return selectedInvoice.items.reduce((sum, item) => {
      const returnQty = returnItems[item.id] || 0;
      return sum + (returnQty * item.unit_price);
    }, 0);
  }, [selectedInvoice, returnItems]);

  // دالة لعرض بطاقة المنتج (للشاشات الصغيرة)
  const renderItemCard = (item: SaleItem) => {
    const maxReturnable = item.quantity - (item.returned_quantity || 0);
    const totalPrice = item.quantity * item.total_price;
    const returnValue = returnItems[item.id] || 0;

    if (maxReturnable <= 0) return null;

    return (
      <Card
        key={item.id}
        className="border-blue-200 dark:border-gray-700 bg-white/50 dark:bg-gray-800/50 backdrop-blur-sm hover:shadow-md transition-all duration-200"
      >
        <CardContent className="p-4">
          <div className="space-y-3">
            {/* رأس البطاقة */}
            <div className="flex justify-between items-start">
              <div className="flex-1">
                <h4 className="font-semibold text-gray-800 dark:text-gray-200 text-sm">
                  {item.product?.name || item.product_name || 'منتج غير معروف'}
                </h4>
                {item.product?.barcode && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    باركود: {item.product.barcode}
                  </p>
                )}
              </div>
              {item.product?.category && (
                <Badge
                  className="text-xs text-white px-2 py-1"
                  style={{ backgroundColor: item.product.category.color }}
                >
                  {item.product.category.name}
                </Badge>
              )}
            </div>

            {/* معلومات المنتج */}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-400">سعر الوحدة:</span>
                  <span className="font-medium text-blue-600 dark:text-blue-400">
                    {Number(item.unit_price).toFixed(2)} ج.م
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-400">الكمية المباعة:</span>
                  <span className="font-medium">{item.quantity}</span>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-400">السعر الإجمالي:</span>
                  <span className="font-medium text-green-600 dark:text-green-400">
                    {Number(totalPrice).toFixed(2)} ج.م
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-400">المسترجعة سابقاً:</span>
                  <span className="font-medium text-orange-600 dark:text-orange-400">
                    {item.returned_quantity || 0}
                  </span>
                </div>
              </div>
            </div>

            {/* قسم الاسترجاع */}
            <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 border border-blue-200 dark:border-blue-800">
              <div className="flex justify-between items-center mb-2">
                <span className="text-sm font-medium text-blue-700 dark:text-blue-300">
                  المتبقي للاسترجاع: {maxReturnable}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600 dark:text-gray-400">الكمية للاسترجاع:</span>
                <Input
                  type="number"
                  min={0}
                  max={maxReturnable}
                  value={returnValue}
                  onChange={(e) => {
                    const value = Math.min(
                      Math.max(0, parseInt(e.target.value) || 0),
                      maxReturnable
                    );
                    setReturnItems({ ...returnItems, [item.id]: value });
                  }}
                  className="w-20 text-center text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white h-9"
                  dir="rtl"
                  disabled={isLoading}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  // دالة لعرض الجدول (للشاشات الكبيرة)
  const renderItemTable = () => {
    return (
      <div className="overflow-x-auto border border-gray-200 dark:border-gray-700 rounded-lg">
        <Table dir="rtl" className="min-w-[800px]">
          <TableHeader className="bg-gray-50 dark:bg-gray-800">
            <TableRow className="dark:border-gray-700">
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">المنتج</TableHead>
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">الفئة</TableHead>
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">سعر الوحدة</TableHead>
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">الكمية المباعة</TableHead>
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">السعر الإجمالي</TableHead>
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">المسترجعة سابقاً</TableHead>
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">المتبقي للاسترجاع</TableHead>
              <TableHead className="text-right font-semibold text-gray-700 dark:text-gray-300 px-4 py-3">الكمية للاسترجاع</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {selectedInvoice?.items.map((item) => {
              const maxReturnable = item.quantity - (item.returned_quantity || 0);
              const totalPrice = item.quantity * item.unit_price;
              const returnValue = returnItems[item.id] || 0;
              
              return maxReturnable > 0 ? (
                <TableRow key={item.id} className="dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                  <TableCell className="font-medium text-gray-900 dark:text-gray-200 px-4 py-3">
                    <div>
                      <div className="font-semibold">{item.product?.name || item.product_name || 'منتج غير معروف'}</div>
                      {item.product?.barcode && (
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">باركود: {item.product.barcode}</div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    {item.product?.category ? (
                      <Badge
                        className="text-xs text-white px-2 py-1"
                        style={{ backgroundColor: item.product.category.color }}
                      >
                        {item.product.category.name}
                      </Badge>
                    ) : (
                      <span className="text-gray-400">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-blue-600 dark:text-blue-400 font-medium px-4 py-3">
                    {Number(item.unit_price).toFixed(2)} ج.م
                  </TableCell>
                  <TableCell className="px-4 py-3">{item.quantity}</TableCell>
                  <TableCell className="text-green-600 dark:text-green-400 font-medium px-4 py-3">
                    {Number(totalPrice).toFixed(2)} ج.م
                  </TableCell>
                  <TableCell className="text-orange-600 dark:text-orange-400 px-4 py-3">
                    {item.returned_quantity || 0}
                  </TableCell>
                  <TableCell className="font-medium px-4 py-3">{maxReturnable}</TableCell>
                  <TableCell className="px-4 py-3">
                    <Input
                      type="number"
                      min={0}
                      max={maxReturnable}
                      value={returnValue}
                      onChange={(e) => {
                        const value = Math.min(
                          Math.max(0, parseInt(e.target.value) || 0),
                          maxReturnable
                        );
                        setReturnItems({ ...returnItems, [item.id]: value });
                      }}
                      className="w-20 text-center text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white h-9"
                      dir="rtl"
                      disabled={isLoading}
                    />
                  </TableCell>
                </TableRow>
              ) : null;
            })}
          </TableBody>
        </Table>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogClose}>
      <DialogContent className="w-[95vw] sm:max-w-4xl lg:max-w-6xl max-h-[90vh] overflow-auto bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm border-0 shadow-2xl p-0" dir="rtl">
        {/* الهيدر */}
        <DialogHeader className="bg-gradient-to-r from-blue-500 to-purple-500 text-white p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <RotateCcw className="w-6 h-6" />
              <DialogTitle className="text-xl font-bold">استرجاع منتجات</DialogTitle>
            </div>
            <DialogClose asChild>
              <Button 
                variant="ghost" 
                size="icon"
                className="text-white hover:bg-white/20 h-8 w-8"
              >
                <X className="w-4 h-4" />
              </Button>
            </DialogClose>
          </div>
          
          {selectedInvoice && (
            <DialogDescription className="text-white/90 mt-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4" />
                  <span>فاتورة رقم: <strong>{selectedInvoice.invoice_number}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span>{format(new Date(selectedInvoice.created_at), 'yyyy/MM/dd HH:mm', { locale: ar })}</span>
                </div>
                <div className="flex items-center gap-2">
                  <DollarSign className="w-4 h-4" />
                  <span>المبلغ: <strong>{Number(selectedInvoice.total_amount).toFixed(2)} ج.م</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4" />
                  <span>طريقة الدفع: {getPaymentMethodName(selectedInvoice.payment_method)}</span>
                </div>
              </div>
            </DialogDescription>
          )}
        </DialogHeader>

        {/* المحتوى الرئيسي */}
        <ScrollArea className="flex-1 p-6">
          <div className="space-y-6">
            {/* عرض رسالة الاستجابة */}
            {returnResponse && (
              <Card className={`border-0 ${
                returnResponse.success 
                  ? "bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-200" 
                  : "bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200"
              }`}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    {returnResponse.success ? (
                      <CheckCircle className="w-5 h-5" />
                    ) : (
                      <AlertCircle className="w-5 h-5" />
                    )}
                    <div className="flex-1">
                      <div className="font-semibold">{returnResponse.message}</div>
                      {returnResponse.success && returnResponse.data && (
                        <div className="text-sm mt-1">
                          رقم الاسترجاع: <Badge variant="secondary">{returnResponse.data.return_id}</Badge>
                        </div>
                      )}
                      {returnResponse.error && (
                        <div className="text-sm mt-1">الخطأ: {returnResponse.error}</div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ملخص الاسترجاع */}
            {totalReturnedQuantity > 0 && (
              <Card className="bg-gradient-to-r from-orange-50 to-amber-50 dark:from-orange-900/10 dark:to-amber-900/10 border-orange-200 dark:border-orange-800">
                <CardContent className="p-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                    <div>
                      <div className="text-sm text-orange-600 dark:text-orange-400">الكمية المسترجعة</div>
                      <div className="text-2xl font-bold text-orange-700 dark:text-orange-300">
                        {totalReturnedQuantity}
                      </div>
                    </div>
                    <div>
                      <div className="text-sm text-red-600 dark:text-red-400">المبلغ المسترجع</div>
                      <div className="text-2xl font-bold text-red-700 dark:text-red-300">
                        {totalRefundAmount.toFixed(2)} ج.م
                      </div>
                    </div>
                    <div>
                      <div className="text-sm text-green-600 dark:text-green-400">الإجمالي بعد الاسترجاع</div>
                      <div className="text-2xl font-bold text-green-700 dark:text-green-300">
                        {totalAfterReturn.toFixed(2)} ج.م
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* المنتجات */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Package className="w-5 h-5 text-blue-500" />
                <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-200">
                  المنتجات القابلة للاسترجاع
                </h3>
              </div>

              {/* Card layout for small screens */}
              <div className="grid grid-cols-1 gap-4 md:hidden">
                {selectedInvoice?.items.map(renderItemCard)}
              </div>
              
              {/* Table layout for medium and larger screens */}
              <div className="hidden md:block">
                {renderItemTable()}
              </div>
            </div>
          </div>
        </ScrollArea>

        {/* الفوتر */}
        <DialogFooter className="bg-gray-50 dark:bg-gray-800/50 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
          <div className="flex flex-col sm:flex-row gap-3 w-full">
            <Button
              onClick={() => onConfirmReturn(true)}
              disabled={isLoading || Object.values(returnItems).every((q) => q === 0)}
              className="flex-1 bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white py-3 px-6 font-semibold shadow-lg transition-all duration-200"
            >
              {isLoading ? (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  جاري المعالجة...
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Printer className="w-5 h-5" />
                  تأكيد وطباعة
                </div>
              )}
            </Button>
            
            <Button
              onClick={() => onConfirmReturn(false)}
              disabled={isLoading || Object.values(returnItems).every((q) => q === 0)}
              className="flex-1 bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 text-white py-3 px-6 font-semibold shadow-lg transition-all duration-200"
            >
              {isLoading ? (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  جاري المعالجة...
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5" />
                  تأكيد بدون طباعة
                </div>
              )}
            </Button>
            
            <DialogClose asChild>
              <Button 
                variant="outline" 
                className="dark:bg-gray-700 dark:hover:bg-gray-600 dark:text-gray-200 dark:border-gray-600 py-3 px-6 font-semibold"
                disabled={isLoading}
              >
                إلغاء
              </Button>
            </DialogClose>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ReturnDialog;