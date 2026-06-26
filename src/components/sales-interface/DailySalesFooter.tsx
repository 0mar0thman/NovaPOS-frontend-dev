import { useState, useEffect, useCallback } from "react";
import api from "@/lib/axios";
import { useToast } from "@/hooks/use-toast";
import { format, startOfDay, endOfDay, isToday } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Undo2,
  ShoppingBag,
  FileText,
  Package,
  Loader2,
  Calendar,
  User,
  Receipt,
  RefreshCw,
  Tag,
  Percent,
  DollarSign,
  ShoppingCart,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { useUser } from "@/components/dashboard/UserContext";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";

interface DailySalesFooterProps {
  saleTrigger?: number;
  returnTrigger?: number;
  onNewSale?: (saleData: any) => void;
  onNewReturn?: (returnData: any) => void;
}

const DailySalesFooter = ({
  saleTrigger = 0,
  returnTrigger = 0,
  onNewSale,
  onNewReturn,
}: DailySalesFooterProps) => {
  const { currentUser } = useUser();
  const [dailyData, setDailyData] = useState({
    total: 0,
    invoiceCount: 0,
    itemCount: 0,
    invoices: [] as any[],
  });
  const [isLoading, setIsLoading] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [expandedInvoices, setExpandedInvoices] = useState<Set<string>>(new Set());
  const { toast } = useToast();

  const fetchDailySales = useCallback(async () => {
    if (!currentUser?.id) {
      console.log("No user logged in");
      setDailyData({
        total: 0,
        invoiceCount: 0,
        itemCount: 0,
        invoices: [],
      });
      return;
    }

    try {
      setIsLoading(true);

      const response = await api.get("/api/sales-invoices", {
        params: {
          user_id: currentUser.id,
          status: "paid",
          include: "items",
          order_by: "created_at",
          order_direction: "desc",
          _t: new Date().getTime(),
        },
        headers: {
          Authorization: `Bearer ${localStorage.getItem("auth_token")}`,
          "Cache-Control": "no-cache",
        },
      });

      const invoicesData = Array.isArray(response.data)
        ? response.data
        : response.data?.invoices
        ? response.data.invoices
        : response.data?.data
        ? response.data.data
        : [];

      const start = startOfDay(new Date());
      const end = endOfDay(new Date());

      const { filteredInvoices, total, totalItems } = processInvoices(
        invoicesData,
        start,
        end
      );

      setDailyData({
        total,
        invoiceCount: filteredInvoices.length,
        itemCount: totalItems,
        invoices: filteredInvoices,
      });

      setLastUpdate(new Date());
    } catch (error: any) {
      console.error("Error fetching daily sales:", error);
      toast({
        title: "خطأ",
        description: "فشل تحميل إجمالي المبيعات اليومية",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, toast]);

  const processInvoices = (invoices: any[], start: Date, end: Date) => {
    if (!invoices || !Array.isArray(invoices)) {
      return { filteredInvoices: [], total: 0, totalItems: 0 };
    }

    const filteredInvoices = invoices
      .filter((invoice) => {
        if (!invoice.created_at || !invoice.user_id) return false;

        const invoiceDate = new Date(invoice.created_at);
        return isToday(invoiceDate) && invoice.user_id === currentUser?.id;
      })
      .map((invoice) => {
        const items = invoice.items || [];
        const totalItems = items.reduce(
          (sum: number, item: any) => sum + (Number(item.quantity) || 0),
          0
        );
        const totalReturnedItems = items.reduce(
          (sum: number, item: any) =>
            sum + (Number(item.returned_quantity) || 0),
          0
        );

        // حساب إجمالي الخصم للفاتورة
        const totalDiscount = items.reduce((sum: number, item: any) => {
          const quantity = Number(item.quantity) || 0;
          const returned = Number(item.returned_quantity) || 0;
          const effectiveQuantity = Math.max(0, quantity - returned);
          const unitPrice = Number(item.unit_price) || 0;
          const discount = Number(item.discount) || 0;
          const discountAmount = (unitPrice * effectiveQuantity * discount) / 100;
          return sum + discountAmount;
        }, 0);

        return {
          ...invoice,
          items,
          hasReturns: totalReturnedItems > 0,
          totalReturnedItems,
          totalItems,
          totalDiscount,
          returnStatus:
            totalReturnedItems > 0
              ? totalReturnedItems === totalItems
                ? "full"
                : "partial"
              : null,
        };
      });

    const { total, totalItems: itemsCount } = filteredInvoices.reduce(
      (acc, invoice) => {
        const invoiceResult = (invoice.items || []).reduce(
          (itemAcc: any, item: any) => {
            const quantity = Number(item.quantity) || 0;
            const returned = Number(item.returned_quantity) || 0;
            const effectiveQuantity = Math.max(0, quantity - returned);
            const unitPrice = Number(item.unit_price) || 0;
            const discount = Number(item.discount) || 0;
            const discountedPrice = unitPrice * (1 - discount / 100);

            return {
              total: itemAcc.total + discountedPrice * effectiveQuantity,
              items: itemAcc.items + effectiveQuantity,
            };
          },
          { total: 0, items: 0 }
        );

        return {
          total: acc.total + invoiceResult.total,
          totalItems: acc.totalItems + invoiceResult.items,
        };
      },
      { total: 0, totalItems: 0 }
    );

    return { filteredInvoices, total, totalItems: itemsCount };
  };

  const handleNewSale = useCallback(
    (saleData: any) => {
      if (saleData && currentUser?.id === saleData.user_id) {
        setDailyData((prev) => {
          const newInvoice = {
            ...saleData,
            items: saleData.items || [],
            hasReturns: false,
            totalReturnedItems: 0,
            totalItems:
              saleData.items?.reduce(
                (sum: number, item: any) => sum + (Number(item.quantity) || 0),
                0
              ) || 0,
            totalDiscount: saleData.items?.reduce((sum: number, item: any) => {
              const quantity = Number(item.quantity) || 0;
              const unitPrice = Number(item.unit_price) || 0;
              const discount = Number(item.discount) || 0;
              return sum + (unitPrice * quantity * discount) / 100;
            }, 0) || 0,
            returnStatus: null,
          };

          const newTotal = prev.total + (Number(saleData.total_amount) || 0);
          const newItemCount = prev.itemCount + (newInvoice.totalItems || 0);

          return {
            total: newTotal,
            invoiceCount: prev.invoiceCount + 1,
            itemCount: newItemCount,
            invoices: [newInvoice, ...prev.invoices],
          };
        });

        setLastUpdate(new Date());
        toast({
          title: "تم تحديث المبيعات",
          description: "تم إضافة البيع الجديد إلى الإحصائيات",
          variant: "default",
        });
      }
    },
    [currentUser, toast]
  );

  const handleNewReturn = useCallback(
    (returnData: any) => {
      if (returnData && returnData.invoice_id) {
        setDailyData((prev) => {
          const updatedInvoices = prev.invoices.map((invoice) => {
            if (invoice.id === returnData.invoice_id) {
              const updatedItems = invoice.items.map((item: any) => {
                if (item.id === returnData.item_id) {
                  const newReturnedQty =
                    (Number(item.returned_quantity) || 0) +
                    (Number(returnData.quantity) || 0);
                  return { ...item, returned_quantity: newReturnedQty };
                }
                return item;
              });

              const totalItems = updatedItems.reduce(
                (sum: number, item: any) => sum + (Number(item.quantity) || 0),
                0
              );
              const totalReturnedItems = updatedItems.reduce(
                (sum: number, item: any) =>
                  sum + (Number(item.returned_quantity) || 0),
                0
              );

              const totalDiscount = updatedItems.reduce((sum: number, item: any) => {
                const quantity = Number(item.quantity) || 0;
                const returned = Number(item.returned_quantity) || 0;
                const effectiveQuantity = Math.max(0, quantity - returned);
                const unitPrice = Number(item.unit_price) || 0;
                const discount = Number(item.discount) || 0;
                const discountAmount = (unitPrice * effectiveQuantity * discount) / 100;
                return sum + discountAmount;
              }, 0);

              return {
                ...invoice,
                items: updatedItems,
                hasReturns: totalReturnedItems > 0,
                totalReturnedItems,
                totalItems,
                totalDiscount,
                returnStatus:
                  totalReturnedItems > 0
                    ? totalReturnedItems === totalItems
                      ? "full"
                      : "partial"
                    : null,
              };
            }
            return invoice;
          });

          const { total, totalItems } = updatedInvoices.reduce(
            (acc, invoice) => {
              const invoiceResult = (invoice.items || []).reduce(
                (itemAcc: any, item: any) => {
                  const quantity = Number(item.quantity) || 0;
                  const returned = Number(item.returned_quantity) || 0;
                  const effectiveQuantity = Math.max(0, quantity - returned);
                  const unitPrice = Number(item.unit_price) || 0;
                  const discount = Number(item.discount) || 0;
                  const discountedPrice = unitPrice * (1 - discount / 100);

                  return {
                    total: itemAcc.total + discountedPrice * effectiveQuantity,
                    items: itemAcc.items + effectiveQuantity,
                  };
                },
                { total: 0, items: 0 }
              );

              return {
                total: acc.total + invoiceResult.total,
                totalItems: acc.totalItems + invoiceResult.items,
              };
            },
            { total: 0, totalItems: 0 }
          );

          return {
            total,
            invoiceCount: prev.invoiceCount,
            itemCount: totalItems,
            invoices: updatedInvoices,
          };
        });

        setLastUpdate(new Date());
        toast({
          title: "تم تحديث المرتجعات",
          description: "تم تحديث الإحصائيات بعد عملية الإرجاع",
          variant: "default",
        });
      }
    },
    [toast]
  );

  useEffect(() => {
    if (onNewSale) {
      onNewSale(handleNewSale);
    }
    if (onNewReturn) {
      onNewReturn(handleNewReturn);
    }
  }, [onNewSale, onNewReturn, handleNewSale, handleNewReturn]);

  useEffect(() => {
    fetchDailySales();
  }, [fetchDailySales, saleTrigger, returnTrigger]);

  useEffect(() => {
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);

    const timeToMidnight = tomorrow.getTime() - now.getTime();

    const timeout = setTimeout(() => {
      setDailyData({
        total: 0,
        invoiceCount: 0,
        itemCount: 0,
        invoices: [],
      });
      setTimeout(() => fetchDailySales(), 1000);
    }, timeToMidnight);

    return () => clearTimeout(timeout);
  }, [fetchDailySales]);

  const toggleInvoiceExpansion = (invoiceId: string) => {
    setExpandedInvoices(prev => {
      const newSet = new Set(prev);
      if (newSet.has(invoiceId)) {
        newSet.delete(invoiceId);
      } else {
        newSet.add(invoiceId);
      }
      return newSet;
    });
  };

  const getReturnStatusColor = (returnStatus: string | null) => {
    switch (returnStatus) {
      case "full":
        return "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800";
      case "partial":
        return "bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800";
      default:
        return "";
    }
  };

  const getPaymentMethodText = (method: string) => {
    switch (method) {
      case "cash":
        return "نقدي";
      case "vodafone_cash":
        return "فودافون كاش";
      case "instapay":
        return "انستا باي";
      default:
        return method;
    }
  };

  const handleManualRefresh = () => {
    fetchDailySales();
    toast({
      title: "جاري التحديث",
      description: "يتم تحديث البيانات الآن...",
    });
  };

  const calculateItemFinalPrice = (item: any) => {
    const quantity = Number(item.quantity) || 0;
    const returned = Number(item.returned_quantity) || 0;
    const effectiveQuantity = Math.max(0, quantity - returned);
    const unitPrice = Number(item.unit_price) || 0;
    const discount = Number(item.discount) || 0;
    const discountedPrice = unitPrice * (1 - discount / 100);
    return discountedPrice * effectiveQuantity;
  };

  return (
    <div
      className="fixed bottom-0 left-0 right-0 
                bg-white/80 dark:bg-slate-800/90 
                backdrop-blur-sm 
                border-t border-gray-200 dark:border-gray-700 
                shadow-xl z-50 transition-all duration-300" 
    >
      <div className="container mx-auto px-4 py-1 ">
        <div className="flex flex-col md:flex-row justify-between items-center gap-3">
          {/* الجزء الأيسر: معلومات المستخدم والتفاصيل */}
          <div className="flex items-center gap-4">
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="outline"
                  className="flex items-center gap-2 px-4 py-2 rounded-xl 
                    text-blue-600 dark:text-blue-400 border-blue-300 dark:border-blue-500
                    hover:bg-blue-50 dark:hover:bg-slate-700 hover:shadow-md
                    font-semibold transition-all duration-300 ease-in-out"
                  disabled={isLoading || !currentUser}
                >
                  {isLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <FileText className="w-5 h-5" />
                      <span className="hidden sm:inline">التفاصيل</span>
                    </>
                  )}
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden flex flex-col bg-white/95 dark:bg-slate-800/80 backdrop-blur-sm border-blue-100 dark:border-slate-700 rounded-2xl shadow-2xl">
                <DialogHeader className="flex flex-row items-center justify-between pb-4 border-b border-gray-200 dark:border-gray-600">
                  <DialogTitle className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-3">
                    <Receipt className="w-6 h-6 sm:w-8 sm:h-8 text-blue-500" />
                    <span className="text-base sm:text-xl">
                      تقرير المبيعات اليومي لـ {currentUser?.name || "المستخدم"}
                    </span>
                  </DialogTitle>
                  <div className="flex items-center gap-2">
                    <div className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                      آخر تحديث: {format(lastUpdate, "HH:mm")}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleManualRefresh}
                      disabled={isLoading}
                      className="flex items-center gap-2"
                    >
                      {isLoading ? (
                        <Loader2 className="w-3 h-3 sm:w-4 sm:h-4 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3 sm:w-4 sm:h-4" />
                      )}
                      <span className="hidden sm:inline">تحديث</span>
                    </Button>
                  </div>
                </DialogHeader>
                <ScrollArea className="flex-1 pr-4 py-4 overflow-auto">
                  <div className="space-y-4">
                    {dailyData.invoices.length === 0 ? (
                      <div className="text-center py-8 sm:py-12 text-gray-500 dark:text-gray-400">
                        <Receipt className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-4 text-gray-300 dark:text-gray-600 opacity-50" />
                        <p className="text-sm sm:text-lg font-medium mb-2">
                          لا توجد فواتير لهذا اليوم
                        </p>
                        <p className="text-xs sm:text-sm">
                          ستظهر الفواتير هنا بعد إتمام عمليات البيع
                        </p>
                      </div>
                    ) : (
                      dailyData.invoices.map((invoice) => (
                        <Card
                          key={invoice.id}
                          className={`border-2 transition-all duration-300 hover:shadow-lg ${
                            invoice.hasReturns
                              ? invoice.returnStatus === "full"
                                ? "border-red-200 dark:border-red-800 bg-red-50/50 dark:bg-red-900/10"
                                : "border-yellow-200 dark:border-yellow-800 bg-yellow-50/50 dark:bg-yellow-900/10"
                              : "border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-800"
                          }`}
                        >
                          <CardContent className="p-4 sm:p-6">
                            {/* رأس الفاتورة */}
                            <div className="flex flex-col lg:flex-row justify-between items-start gap-4 mb-4">
                              <div className="space-y-3 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge className="bg-blue-500 text-white px-2 py-1 text-xs sm:text-sm font-semibold">
                                    #{invoice.invoice_number}
                                  </Badge>
                                  {invoice.hasReturns && (
                                    <Badge
                                      className={`px-2 py-1 text-xs sm:text-sm font-semibold flex items-center gap-1 ${getReturnStatusColor(
                                        invoice.returnStatus
                                      )}`}
                                    >
                                      <Undo2 className="w-3 h-3 sm:w-4 sm:h-4" />
                                      {invoice.returnStatus === "full"
                                        ? `مسترجع بالكامل`
                                        : `مسترجع جزئيًا`}
                                    </Badge>
                                  )}
                                  <Badge
                                    variant="outline"
                                    className="flex items-center gap-1 text-gray-600 dark:text-gray-400 border-gray-300 dark:border-gray-600 text-xs sm:text-sm"
                                  >
                                    <Package className="w-3 h-3 sm:w-4 sm:h-4" />
                                    {invoice.totalItems} منتج
                                  </Badge>
                                </div>
                                
                                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-xs sm:text-sm">
                                  <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-700 px-2 sm:px-3 py-1 rounded-lg">
                                    <Calendar className="w-3 h-3 sm:w-4 sm:h-4 text-gray-500" />
                                    <span className="font-medium text-gray-700 dark:text-gray-300">
                                      {format(
                                        new Date(invoice.created_at),
                                        "dd/MM/yyyy - HH:mm"
                                      )}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-700 px-2 sm:px-3 py-1 rounded-lg">
                                    <User className="w-3 h-3 sm:w-4 sm:h-4 text-gray-500" />
                                    <span className="font-medium text-gray-700 dark:text-gray-300">
                                      {currentUser?.name || "غير معروف"}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="text-right space-y-2 w-full lg:w-auto">
                                <div className="text-lg sm:text-2xl font-bold text-green-600 dark:text-green-400">
                                  {Number(invoice.total_amount).toFixed(2)} ج.م
                                </div>
                                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 justify-end">
                                  <div className="text-xs sm:text-sm text-gray-600 dark:text-gray-400">
                                    طريقة الدفع:
                                  </div>
                                  <Badge className="bg-purple-500 text-white text-xs sm:text-sm">
                                    {getPaymentMethodText(invoice.payment_method)}
                                  </Badge>
                                </div>
                                {invoice.totalDiscount > 0 && (
                                  <div className="flex items-center gap-1 sm:gap-2 justify-end text-xs sm:text-sm">
                                    <Tag className="w-3 h-3 sm:w-4 sm:h-4 text-orange-500" />
                                    <span className="text-orange-600 dark:text-orange-400">
                                      خصم: {invoice.totalDiscount.toFixed(2)} ج.م
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <Separator className="my-3 sm:my-4" />

                            {/* زر عرض/إخفاء التفاصيل */}
                            <Button
                              variant="ghost"
                              className="w-full flex items-center justify-between p-2 mb-3"
                              onClick={() => toggleInvoiceExpansion(invoice.id)}
                            >
                              <span className="flex items-center gap-2 text-sm font-medium">
                                <ShoppingCart className="w-4 h-4 text-blue-500" />
                                المنتجات المشتراة ({invoice.items.length})
                              </span>
                              {expandedInvoices.has(invoice.id) ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </Button>

                            {/* تفاصيل المنتجات */}
                            {expandedInvoices.has(invoice.id) && (
                              <div className="space-y-3 animate-in fade-in duration-300">
                                {invoice.items.map((item: any, index: number) => {
                                  const finalPrice = calculateItemFinalPrice(item);
                                  const originalPrice = (Number(item.unit_price) || 0) * (Number(item.quantity) || 0);
                                  const discountAmount = originalPrice - finalPrice;
                                  const hasReturn = Number(item.returned_quantity) > 0;

                                  return (
                                    <div
                                      key={item.id || index}
                                      className={`flex flex-col sm:flex-row justify-between items-start gap-3 p-3 rounded-lg border ${
                                        hasReturn
                                          ? "border-red-200 dark:border-red-800 bg-red-50/30 dark:bg-red-900/10"
                                          : "border-gray-200 dark:border-gray-600 bg-gray-50/50 dark:bg-gray-700/30"
                                      }`}
                                    >
                                      <div className="flex-1 space-y-2">
                                        <div className="space-y-1">
                                          <div className="font-medium text-gray-900 dark:text-white text-sm">
                                            {item.product_name || "منتج غير معروف"}
                                          </div>
                                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                                            <span>السعر: {Number(item.unit_price).toFixed(2)} ج.م</span>
                                            <span>الكمية: {Number(item.quantity)}</span>
                                            {hasReturn && (
                                              <span className="text-red-500 col-span-2">
                                                مسترجع: {Number(item.returned_quantity)}
                                              </span>
                                            )}
                                            {Number(item.discount) > 0 && (
                                              <span className="text-orange-500 flex items-center gap-1 col-span-2">
                                                <Percent className="w-3 h-3" />
                                                خصم: {Number(item.discount)}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-3 text-right w-full sm:w-auto">
                                        <div className="space-y-1">
                                          {discountAmount > 0 && (
                                            <div className="text-xs text-gray-500 dark:text-gray-400 line-through">
                                              {originalPrice.toFixed(2)} ج.م
                                            </div>
                                          )}
                                          <div className={`font-bold text-sm ${
                                            hasReturn ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"
                                          }`}>
                                            {finalPrice.toFixed(2)} ج.م
                                          </div>
                                          {discountAmount > 0 && (
                                            <div className="text-xs text-orange-600 dark:text-orange-400 flex items-center gap-1">
                                              <Tag className="w-3 h-3" />
                                              وفرت {discountAmount.toFixed(2)} ج.م
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* ملخص الفاتورة */}
                            <div className="mt-3 sm:mt-4 pt-3 sm:pt-4 border-t border-gray-200 dark:border-gray-600">
                              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs sm:text-sm">
                                <div className="space-y-1 text-gray-600 dark:text-gray-400">
                                  <div className="flex items-center gap-2">
                                    <ShoppingBag className="w-3 h-3 sm:w-4 sm:h-4" />
                                    إجمالي المنتجات: {invoice.totalItems}
                                  </div>
                                  {invoice.totalReturnedItems > 0 && (
                                    <div className="flex items-center gap-2 text-red-500">
                                      <Undo2 className="w-3 h-3 sm:w-4 sm:h-4" />
                                      المنتجات المسترجعة: {invoice.totalReturnedItems}
                                    </div>
                                  )}
                                </div>
                                <div className="space-y-1 text-right">
                                  {invoice.totalDiscount > 0 && (
                                    <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400 justify-end">
                                      <Percent className="w-3 h-3 sm:w-4 sm:h-4" />
                                      إجمالي الخصم: {invoice.totalDiscount.toFixed(2)} ج.م
                                    </div>
                                  )}
                                  <div className="flex items-center gap-2 text-green-600 dark:text-green-400 font-bold justify-end">
                                    <DollarSign className="w-3 h-3 sm:w-4 sm:h-4" />
                                    المبلغ النهائي: {Number(invoice.total_amount).toFixed(2)} ج.م
                                  </div>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))
                    )}
                  </div>
                </ScrollArea>
              </DialogContent>
            </Dialog>

            <div className="hidden sm:flex items-center gap-3">
              <div className="text-sm font-semibold text-gray-700 dark:text-gray-200">
                البائع:{" "}
                <span className="text-blue-600 dark:text-blue-400 font-bold">
                  {currentUser?.name || "غير معروف"}
                </span>
              </div>
            </div>
          </div>

          {/* الجزء الأيمن: إحصائيات المبيعات */}
          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleManualRefresh}
              disabled={isLoading}
              className="h-7 w-7 sm:h-8 sm:w-8 p-0"
            >
              {isLoading ? (
                <Loader2 className="w-3 h-3 sm:w-4 sm:h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3 sm:w-4 sm:h-4" />
              )}
            </Button>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <StatCard
                icon={<ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />}
                title="الإجمالي"
                value={`${dailyData.total.toFixed(2)}`}
                loading={isLoading}
                currency="ج.م"
              />
              <StatCard
                icon={<FileText className="w-4 h-4 sm:w-5 sm:h-5" />}
                title="الفواتير"
                value={dailyData.invoiceCount.toString()}
                loading={isLoading}
              />
              <StatCard
                icon={<Package className="w-4 h-4 sm:w-5 sm:h-5" />}
                title="المنتجات"
                value={dailyData.itemCount.toString()}
                loading={isLoading}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// مكونات مساعدة
const StatCard = ({
  icon,
  title,
  value,
  loading,
  currency,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  loading: boolean;
  currency?: string;
}) => (
  <div className="flex items-center gap-2 sm:gap-3 bg-gradient-to-r from-blue-50 to-blue-100 dark:from-blue-900/20 dark:to-blue-800/20 backdrop-blur-sm px-3 py-2 sm:px-4 sm:py-3 rounded-xl shadow-sm hover:shadow-md transition-all duration-200 min-w-[90px] sm:min-w-[120px] border border-blue-200 dark:border-blue-700">
    <div className="text-blue-600 dark:text-blue-400 bg-blue-100 dark:bg-blue-800 p-1 sm:p-2 rounded-lg">
      {icon}
    </div>
    <div className="min-w-0">
      <div className="text-xs font-medium text-blue-600 dark:text-blue-400 truncate">
        {title}
      </div>
      <div className="text-sm sm:text-lg font-bold text-gray-900 dark:text-white flex items-center gap-1 truncate">
        {loading ? <Loader2 className="w-3 h-3 sm:w-5 sm:h-5 animate-spin" /> : value}
        {currency && <span className="text-xs sm:text-sm text-blue-500">{currency}</span>}
      </div>
    </div>
  </div>
);

export default DailySalesFooter;