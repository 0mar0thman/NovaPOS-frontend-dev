import { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Plus, Minus, Trash2, Printer, Receipt, Wallet, CreditCard, User, Percent, RotateCcw, ShoppingCart, Tag, Smartphone, FileText } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/axios";
import debounce from "lodash/debounce";
import SelectComponent, { SingleValue, ActionMeta, InputActionMeta } from "react-select";
import Spinner from 'react-spinner';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Can } from '@/components/Can';

interface CartItem {
  id: string;
  name: string;
  sale_price: number;
  quantity: number;
  stock: number;
  discount: number;
  category?: {
    name: string;
    color: string;
  };
  standard: 'unit' | 'gram';
}

type PaymentMethod = "cash" | "vodafone_cash" | "insta_pay";

interface Customer {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  created_at: string;
}

interface CustomerOption {
  value: string;
  label: string;
  customer: Customer;
}

interface CartProps {
  cart: CartItem[];
  isLoading: boolean;
  paymentMethod: PaymentMethod;
  setPaymentMethod: (value: PaymentMethod) => void;
  customerName: string;
  setCustomerName: (value: string) => void;
  customerPhone: string;
  setCustomerPhone: (value: string) => void;
  customerId: string | null;
  setCustomerId: (value: string | null) => void;
  updateQuantity: (id: string, quantity: number) => void;
  removeFromCart: (id: string) => void;
  updateDiscount: (id: string, discount: number) => void;
  calculateTotal: () => number;
  onCheckout: (printAfterSave: boolean, customerName: string, customerPhone: string, customerId: string | null) => void;
  showHistory: boolean;
  setShowHistory: (value: boolean) => void;
  getPaymentMethodName?: (method: string) => string;
}

const customerSchema = z.object({
  name: z.string().min(2, "يجب أن يكون الاسم على الأقل حرفين").max(255, "الاسم طويل جدًا"),
  phone: z
    .string()
    .min(10, "يجب أن يكون الهاتف على الأقل 10 أرقام")
    .max(20, "رقم الهاتف طويل جدًا")
    .regex(/^01[0-2,5]\d{8}$/, "رقم الهاتف غير صالح. يجب أن يكون 11 رقمًا ويبدأ بـ 01")
    .optional()
    .or(z.literal("")),
});

const Cart = ({
  cart,
  isLoading,
  paymentMethod,
  setPaymentMethod,
  customerName,
  setCustomerName,
  customerPhone,
  setCustomerPhone,
  customerId,
  setCustomerId,
  updateQuantity,
  removeFromCart,
  updateDiscount,
  calculateTotal,
  onCheckout,
  showHistory,
}: CartProps) => {
  const [isCustomerDialogOpen, setIsCustomerDialogOpen] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isCustomerSearchLoading, setIsCustomerSearchLoading] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [localDiscounts, setLocalDiscounts] = useState<{ [id: string]: number }>({});
  const { toast } = useToast();

  const pressTimer = useRef<NodeJS.Timeout | null>(null);
  const pressInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  const discountPressTimer = useRef<NodeJS.Timeout | null>(null);
  const discountPressInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  // Sync local discounts with cart props
  useEffect(() => {
    const newLocalDiscounts: { [id: string]: number } = {};
    cart.forEach(item => {
      newLocalDiscounts[item.id] = item.discount || 0;
    });
    setLocalDiscounts(newLocalDiscounts);
  }, [cart]);

  // Debounced update to server and parent
  const debouncedUpdateDiscount = useCallback(
    debounce(async (id: string, newDiscount: number) => {
      if (isNaN(newDiscount)) {
        newDiscount = 0;
      }
      try {
        await api.put(`/api/products/${id}`, { discount: newDiscount }, {
          headers: { Authorization: `Bearer ${localStorage.getItem("auth_token")}` },
        });
        if (typeof updateDiscount === 'function') {
          updateDiscount(id, newDiscount);
        }
      } catch (error: any) {
        console.error("Error updating discount:", error);
        toast({
          title: "خطأ",
          description: error.response?.data?.message || "فشل تحديث الخصم",
          variant: "destructive",
        });
        setLocalDiscounts(prev => ({ ...prev, [id]: cart.find(item => item.id === id)?.discount || 0 }));
      }
    }, 500),
    [cart, toast, updateDiscount]
  );

  // كشف حجم الشاشة
  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);
    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);

  const form = useForm({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: "",
      phone: "",
    },
  });

  const fetchCustomers = useCallback(
    debounce(async (searchTerm: string) => {
      try {
        setIsCustomerSearchLoading(true);
        const response = await api.get("/api/customers", {
          headers: { Authorization: `Bearer ${localStorage.getItem("auth_token")}` },
          params: searchTerm ? { search: searchTerm } : {},
        });
        setCustomers(response.data.data || response.data);
      } catch (error: any) {
        console.error("Error fetching customers:", error);
        toast({
          title: "خطأ",
          description: error.response?.data?.message || "فشل جلب قائمة العملاء",
          variant: "destructive",
        });
      } finally {
        setIsCustomerSearchLoading(false);
      }
    }, 300),
    [toast]
  );

  useEffect(() => {
    fetchCustomers("");
  }, [fetchCustomers]);

  const customerOptions: CustomerOption[] = customers.map((customer) => ({
    value: customer.id,
    label: `${customer.name}${customer.phone ? ` (${customer.phone})` : ''}`,
    customer,
  }));

  const handleCustomerSubmit = async (values: any) => {
    if (values.phone && customers.some((c) => c.phone === values.phone)) {
      toast({
        title: "خطأ",
        description: "رقم الهاتف موجود بالفعل لعميل آخر",
        variant: "destructive",
      });
      return;
    }

    try {
      const customerData = {
        name: values.name.trim(),
        phone: values.phone.trim() || null,
      };

      const response = await api.post("/api/customers", customerData, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("auth_token")}`,
          "Content-Type": "application/json",
        },
      });

      const newCustomer = response.data;
      setCustomers([...customers, newCustomer]);
      setCustomerName(newCustomer.name);
      setCustomerPhone(newCustomer.phone || "");
      setCustomerId(newCustomer.id);
      setIsCustomerDialogOpen(false);
      form.reset({ name: "", phone: "" });

      toast({
        title: "تمت الإضافة بنجاح",
        description: `تم إضافة العميل ${newCustomer.name} إلى قاعدة البيانات`,
      });
    } catch (error: any) {
      console.error("Error adding customer:", error);
      toast({
        title: "خطأ",
        description: error.response?.data?.message || "فشل إضافة العميل",
        variant: "destructive",
      });
    }
  };

  const handleCustomerSelect = (
    option: SingleValue<CustomerOption>,
    actionMeta: ActionMeta<CustomerOption>
  ) => {
    if (actionMeta.action === "clear") {
      setCustomerName("");
      setCustomerPhone("");
      setCustomerId(null);
      form.reset({ name: "", phone: "" });
      return;
    }
    if (option) {
      setCustomerName(option.customer.name);
      setCustomerPhone(option.customer.phone || "");
      setCustomerId(option.customer.id);
      form.setValue("name", option.customer.name);
      form.setValue("phone", option.customer.phone || "");
    }
  };

  const handleCustomerInputChange = (inputValue: string, actionMeta: InputActionMeta) => {
    if (actionMeta.action === "input-change") {
      setCustomerName(inputValue);
      setCustomerId(null);
      fetchCustomers(inputValue);
    }
  };

  const handleCheckout = (printAfterSave: boolean) => {
    const nameToSend = customerName.trim() === "" ? "عميل سريع" : customerName;
    onCheckout(printAfterSave, nameToSend, customerPhone, customerId);
  };

  const handleQuantityChange = (item: CartItem, value: string) => {
    let newQuantity: number;
    if (item.standard === 'gram') {
      newQuantity = parseFloat(value) || 0;
    } else {
      newQuantity = parseInt(value, 10) || 0;
    }
    if (newQuantity <= item.stock && newQuantity >= 0) {
      updateQuantity(item.id, newQuantity);
    }
  };

  const formatQuantity = (quantity: number, standard: 'unit' | 'gram') => {
    if (standard === 'gram') {
      return quantity.toFixed(3);
    }
    return quantity.toString();
  };

  const handleDiscountChange = (item: CartItem, value: string) => {
    let newDiscount = parseFloat(value);
    if (isNaN(newDiscount)) {
      newDiscount = 0;
    }
    if (newDiscount >= 0 && newDiscount <= 100) {
      setLocalDiscounts(prev => ({ ...prev, [item.id]: newDiscount }));
      debouncedUpdateDiscount(item.id, newDiscount);
    }
  };

  const formatDiscount = (discount: number) => {
    return Number(discount).toFixed(1);
  };

  const applyQuickDiscount = (item: CartItem, percentage: number) => {
    setLocalDiscounts(prev => ({ ...prev, [item.id]: percentage }));
    debouncedUpdateDiscount(item.id, percentage);
    toast({
      title: "تم تطبيق الخصم",
      description: `تم تطبيق خصم ${percentage}% على المنتج`,
    });
  };

  const cancelDiscount = (item: CartItem) => {
    setLocalDiscounts(prev => ({ ...prev, [item.id]: 0 }));
    debouncedUpdateDiscount(item.id, 0);
    toast({
      title: "تم إلغاء الخصم",
      description: "تم إعادة تعيين الخصم إلى الصفر",
    });
  };

  // دوال الضغط الطويل للكمية
  const startPress = (item: CartItem, direction: 'increase' | 'decrease') => {
    const step = item.standard === 'gram' ? 0.001 : 1;
    const adjustment = direction === 'increase' ? step : -step;

    updateQuantity(item.id, Math.max(0, Math.min(item.stock, item.quantity + adjustment)));

    pressTimer.current = setTimeout(() => {
      pressInterval.current = setInterval(() => {
        updateQuantity(item.id, Math.max(0, Math.min(item.stock, item.quantity + adjustment)));
      }, 100);
    }, 500);
  };

  const stopPress = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
    if (pressInterval.current) {
      clearInterval(pressInterval.current);
      pressInterval.current = null;
    }
  };

  // دوال الضغط الطويل للخصم
  const startDiscountPress = (item: CartItem, direction: 'increase' | 'decrease') => {
    const step = 1;
    const adjustment = direction === 'increase' ? step : -step;

    const currentDiscount = localDiscounts[item.id] ?? item.discount;
    let newDiscount = Math.max(0, Math.min(100, currentDiscount + adjustment));
    if (isNaN(newDiscount)) {
      newDiscount = 0;
    }
    setLocalDiscounts(prev => ({ ...prev, [item.id]: newDiscount }));
    debouncedUpdateDiscount(item.id, newDiscount);

    discountPressTimer.current = setTimeout(() => {
      discountPressInterval.current = setInterval(() => {
        const current = localDiscounts[item.id] ?? item.discount;
        let updated = Math.max(0, Math.min(100, current + adjustment));
        if (isNaN(updated)) {
          updated = 0;
        }
        setLocalDiscounts(prev => ({ ...prev, [item.id]: updated }));
        debouncedUpdateDiscount(item.id, updated);
      }, 100);
    }, 500);
  };

  const stopDiscountPress = () => {
    if (discountPressTimer.current) {
      clearTimeout(discountPressTimer.current);
      discountPressTimer.current = null;
    }
    if (discountPressInterval.current) {
      clearInterval(discountPressInterval.current);
      discountPressInterval.current = null;
    }
  };

  const unitCount = cart
    .filter((item) => item.standard === "unit")
    .reduce((sum, item) => sum + item.quantity, 0);

  const gramCount = cart
    .filter((item) => item.standard === "gram")
    .reduce((sum, item) => sum + item.quantity, 0)
    .toFixed(3);

  // Adjust calculateTotal to include discount
  const adjustedCalculateTotal = () => {
    return cart.reduce((total, item) => {
      let discount = localDiscounts[item.id] ?? item.discount;
      if (isNaN(discount)) {
        discount = 0;
      }
      const itemPrice = item.sale_price * item.quantity;
      const discountedPrice = itemPrice * (1 - discount / 100);
      return total + discountedPrice;
    }, 0);
  };

  // حساب إجمالي الخصم
  const totalDiscount = cart.reduce((total, item) => {
    let discount = localDiscounts[item.id] ?? item.discount;
    if (isNaN(discount)) {
      discount = 0;
    }
    const itemPrice = item.sale_price * item.quantity;
    const discountAmount = itemPrice * (discount / 100);
    return total + discountAmount;
  }, 0);

        
const getPaymentMethodDisplay = (method) => {
  switch (method) {
    case 'cash':
      return 'الدفع نقداً';
    case 'vodafone_cash':
      return 'فودافون كاش';
    case 'insta_pay':
      return 'انستاباي';
    default:
      return 'اختر طريقة الدفع';
  }
};

  return (
    <>
      <Card className="bg-white/80 dark:bg-slate-800/90 backdrop-blur-sm sticky top-24 transition-all duration-300 border-blue-100 dark:border-blue-700">
        <CardHeader className="p-4 sm:p-6">
          <CardTitle className="flex items-center gap-2 text-lg sm:text-xl text-blue-800 dark:text-blue-300">
            <ShoppingCart className="w-5 h-5" />
            طلباتي
            {cart.length > 0 && (
              <>
                <Badge
                  variant="secondary"
                  className="mr-2 dark:bg-slate-700 dark:text-gray-200 text-xs sm:text-sm"
                >
                  قطع : {unitCount}
                </Badge>
                <Badge
                  variant="secondary"
                  className="mr-2 dark:bg-slate-700 dark:text-gray-200 text-xs sm:text-sm"
                >
                  وزن : {gramCount} كجم
                </Badge>
              </>
            )}
          </CardTitle>
        </CardHeader>
        
        <CardContent className="space-y-2 p-2 sm:p-2">
          {cart.length === 0 ? (
            <div className="text-center text-gray-500 dark:text-gray-400 py-8 text-sm sm:text-base">
              <ShoppingCart className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>لا توجد منتجات في السلة</p>
              <p className="text-sm mt-2">ابدأ بإضافة بعض المنتجات</p>
            </div>
          ) : (
            <>
              {/* 🛒 قسم المنتجات والخصومات */}
              <Card className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-slate-700 dark:to-slate-800 border-blue-200 dark:border-slate-600">
                <CardHeader className="p-3 pb-1 ">
                  <CardTitle className="flex items-center gap-2 text-sm text-blue-700 dark:text-blue-300">
                    <Tag className="w-4 h-4" />
                    المنتجات والعروض
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 p-2">
                  <div className="space-y-2 max-h-60 sm:max-h-80 overflow-y-auto">
                    {cart.map((item) => {
                      const localDiscount = localDiscounts[item.id] ?? item.discount;
                      const discountAmount = (item.sale_price * item.quantity * localDiscount) / 100;
                      const finalPrice = (item.sale_price * item.quantity) - discountAmount;

                      return (
                        <div
                          key={item.id}
                          className="flex flex-col space-y-3 p-3 bg-white/70 dark:bg-slate-600/50 rounded-lg border border-blue-100 dark:border-slate-500"
                        >
                          {/* معلومات المنتج الأساسية */}
                          <div className="flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                              <h4 className="font-semibold text-gray-800 dark:text-gray-200 text-sm sm:text-base truncate">
                                {item.name}
                              </h4>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <p className="text-xs sm:text-sm text-blue-600 dark:text-blue-400">
                                  {item.sale_price.toFixed(2)} ج.م
                                </p>
                                {item.category && (
                                  <Badge
                                    className="text-xs text-white px-1 sm:px-2"
                                    style={{ backgroundColor: item.category.color }}
                                  >
                                    {item.category.name}
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
                              <Button
                                size={isMobile ? "icon" : "sm"}
                                variant="outline"
                                className="dark:border-slate-600 dark:hover:bg-slate-600 h-8 w-8 sm:h-9 sm:w-auto"
                                onPointerDown={() => startPress(item, 'decrease')}
                                onPointerUp={stopPress}
                                onPointerLeave={stopPress}
                                disabled={isLoading || item.quantity <= 0}
                              >
                                <Minus className="w-3 h-3" />
                              </Button>
                              <Input
                                type="number"
                                value={formatQuantity(item.quantity, item.standard)}
                                onChange={(e) => handleQuantityChange(item, e.target.value)}
                                step={item.standard === 'gram' ? 0.001 : 1}
                                min={0}
                                max={item.stock}
                                className="w-16 sm:w-20 text-center dark:bg-slate-700 dark:text-white border-slate-600"
                                disabled={isLoading}
                              />
                              <Button
                                size={isMobile ? "icon" : "sm"}
                                variant="outline"
                                className="dark:border-slate-600 dark:hover:bg-slate-600 h-8 w-8 sm:h-9 sm:w-auto"
                                onPointerDown={() => startPress(item, 'increase')}
                                onPointerUp={stopPress}
                                onPointerLeave={stopPress}
                                disabled={isLoading || item.quantity >= item.stock}
                              >
                                <Plus className="w-3 h-3" />
                              </Button>
                              <Button
                                size={isMobile ? "icon" : "sm"}
                                variant="destructive"
                                className="dark:bg-red-700 dark:hover:bg-red-800 h-8 w-8 sm:h-9 sm:w-auto"
                                onClick={() => removeFromCart(item.id)}
                                disabled={isLoading}
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            </div>
                          </div>

                          {/* إدارة الخصم */}
                          <div className="bg-white/80 dark:bg-slate-600/60 rounded-lg p-3 border border-blue-100 dark:border-slate-500">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <Percent className="w-4 h-4 text-green-500 dark:text-green-400" />
                                <span className="text-sm font-medium dark:text-gray-300">
                                  خصم خاص
                                </span>
                              </div>
                              {localDiscount > 0 && (
                                <Badge variant="outline" className="text-green-600 dark:text-green-400 border-green-200 dark:border-green-800 text-xs">
                                  توفير {discountAmount.toFixed(2)} ج.م
                                </Badge>
                              )}
                            </div>

                            {/* خصومات سريعة */}
                            <div className="flex flex-wrap gap-1 mb-3">
                              {[5, 10, 15, 20, 25, 30].map((percent) => (
                                <Button
                                  key={percent}
                                  size="sm"
                                  variant={localDiscount === percent ? "default" : "outline"}
                                  className={`text-xs h-7 px-2 ${
                                    localDiscount === percent 
                                      ? "bg-green-500 text-white border-green-500" 
                                      : "dark:border-slate-600 dark:hover:bg-slate-600"
                                  }`}
                                  onClick={() => applyQuickDiscount(item, percent)}
                                  disabled={isLoading}
                                >
                                  {percent}%
                                </Button>
                              ))}
                            </div>

                            {/* عداد الخصم */}
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
                                <Button
                                  size={isMobile ? "icon" : "sm"}
                                  variant="outline"
                                  className="dark:border-slate-600 dark:hover:bg-slate-600 h-7 w-7 sm:h-8 sm:w-8"
                                  onPointerDown={() => startDiscountPress(item, 'decrease')}
                                  onPointerUp={stopDiscountPress}
                                  onPointerLeave={stopDiscountPress}
                                  disabled={isLoading || localDiscount <= 0}
                                >
                                  <Minus className="w-3 h-3" />
                                </Button>
                                
                                <div className="relative">
                                  <Input
                                    type="number"
                                    value={formatDiscount(localDiscount)}
                                    onChange={(e) => handleDiscountChange(item, e.target.value)}
                                    step="1"
                                    min="0"
                                    max="100"
                                    className="w-16 sm:w-20 text-center dark:bg-slate-700 dark:text-white border-slate-600 text-sm"
                                    disabled={isLoading}
                                  />
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-500 dark:text-gray-400">
                                    %
                                  </span>
                                </div>
                                
                                <Button
                                  size={isMobile ? "icon" : "sm"}
                                  variant="outline"
                                  className="dark:border-slate-600 dark:hover:bg-slate-600 h-7 w-7 sm:h-8 sm:w-8"
                                  onPointerDown={() => startDiscountPress(item, 'increase')}
                                  onPointerUp={stopDiscountPress}
                                  onPointerLeave={stopDiscountPress}
                                  disabled={isLoading || localDiscount >= 100}
                                >
                                  <Plus className="w-3 h-3" />
                                </Button>
                              </div>

                              <Button
                                size={isMobile ? "icon" : "sm"}
                                variant="outline"
                                onClick={() => cancelDiscount(item)}
                                disabled={isLoading || localDiscount === 0}
                                className="dark:border-slate-600 dark:hover:bg-slate-600 h-7 w-7 sm:h-8 sm:w-8"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </Button>
                            </div>

                            {/* ملخص السعر */}
                            {localDiscount > 0 && (
                              <div className="space-y-1 mt-2 pt-2 border-t border-blue-200 dark:border-slate-500">
                                <div className="flex justify-between items-center text-xs text-gray-600 dark:text-gray-400">
                                  <span>السعر الأصلي:</span>
                                  <span className="line-through">{(item.sale_price * item.quantity).toFixed(2)} ج.م</span>
                                </div>
                                <div className="flex justify-between items-center text-sm font-semibold">
                                  <span className="text-gray-700 dark:text-gray-300">السعر النهائي:</span>
                                  <span className="text-green-600 dark:text-green-400">
                                    {finalPrice.toFixed(2)} ج.م
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              {/* 💰 قسم الملخص المالي */}
              <Card className="bg-gradient-to-br from-green-50 to-emerald-50 dark:from-slate-700 dark:to-slate-800 border-green-200 dark:border-slate-600">
                <CardHeader className="p-3">
                  <CardTitle className="flex items-center gap-2 text-sm text-green-700 dark:text-green-300  p-0">
                    <Receipt className="w-4 h-4" />
                    ملخص الفاتورة
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* إجمالي الخصم */}
                  {totalDiscount > 0 && (
                    <div className="flex justify-between items-center text-sm bg-white/70 dark:bg-slate-600/50 p-3 rounded-lg border border-green-100 dark:border-slate-500">
                      <span className="dark:text-gray-300">إجمالي الخصومات:</span>
                      <span className="text-red-600 dark:text-red-400 font-bold">
                        -{totalDiscount.toFixed(2)} ج.م
                      </span>
                    </div>
                  )}

                  {/* الإجمالي النهائي */}
                  <div className="flex justify-between items-center text-lg font-bold bg-white/80 dark:bg-slate-600/70 p-4 rounded-lg border border-green-200 dark:border-slate-500">
                    <span className="dark:text-gray-300">المبلغ المستحق:</span>
                    <span className="text-green-600 dark:text-green-400 text-xl">
                      {adjustedCalculateTotal().toFixed(2)} ج.م
                    </span>
                  </div>

                  {/* أزرار الإجراءات */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                    <Button
                      onClick={() => handleCheckout(false)}
                      className="w-full bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 dark:from-blue-600 dark:to-indigo-600 dark:hover:from-blue-700 dark:hover:to-indigo-700 text-white text-sm sm:text-base h-12"
                      disabled={isLoading || cart.length === 0}
                    >
                      {isLoading ? (
                        <div className="flex items-center gap-2">
                          <Spinner className="animate-spin h-4 w-4" />
                          جاري المعالجة...
                        </div>
                      ) : (
                        <>
                          <FileText className="w-4 h-4 mr-2" />
                          {isMobile ? "إتمام البيع" : "إتمام البيع (Ctrl+S)"}
                        </>
                      )}
                    </Button>

                    <Button
                      onClick={() => handleCheckout(true)}
                      className="w-full bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 dark:from-green-600 dark:to-emerald-600 dark:hover:from-green-700 dark:hover:to-emerald-700 text-white text-sm sm:text-base h-12"
                      disabled={isLoading || cart.length === 0}
                    >
                      {isLoading ? (
                        <div className="flex items-center gap-2">
                          <Spinner className="animate-spin h-4 w-4" />
                          جاري المعالجة...
                        </div>
                      ) : (
                        <>
                          <Printer className="w-4 h-4 mr-2" />
                          {isMobile ? "طباعة الفاتورة" : "طباعة الفاتورة (Ctrl+P)"}
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* 💳 قسم طريقة الدفع */}
              <Card className="bg-gradient-to-br from-purple-50 to-pink-50 dark:from-slate-700 dark:to-slate-800 border-purple-200 dark:border-slate-600">
                <CardHeader className="p-3">
                  <CardTitle className="flex items-center gap-2 text-sm text-purple-700 dark:text-purple-300">
                    <Wallet className="w-4 h-4" />
                    طريقة الدفع
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Select
                    value={paymentMethod}
                    onValueChange={setPaymentMethod}
                    disabled={isLoading}
                  >
                    <SelectTrigger
                      className="w-full bg-white/70 dark:bg-slate-600/50 border-purple-200 dark:border-slate-500 text-sm sm:text-base h-12"
                      dir="rtl"
                    >
                      <SelectValue>
                        {/* عرض القيمة المختارة */}
                        {getPaymentMethodDisplay(paymentMethod)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-800 dark:border-slate-700">
                      <SelectItem value="cash" className="dark:hover:bg-slate-700 text-sm py-3">
                        <div className="flex items-center">
                          <Wallet className="w-4 h-4 mr-2" />
                          الدفع نقداً
                        </div>
                      </SelectItem>
                      <SelectItem value="vodafone_cash" className="dark:hover:bg-slate-700 text-sm py-3">
                        <div className="flex items-center">
                          <Smartphone className="w-4 h-4 mr-2" />
                          فودافون كاش
                        </div>
                      </SelectItem>
                      <SelectItem value="insta_pay" className="dark:hover:bg-slate-700 text-sm py-3">
                        <div className="flex items-center">
                          <CreditCard className="w-4 h-4 mr-2" />
                          انستاباي
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>

              {/* 👤 قسم بيانات العميل */}
              <Card className="bg-gradient-to-br from-orange-50 to-amber-50 dark:from-slate-700 dark:to-slate-800 border-orange-200 dark:border-slate-600">
                <CardHeader className="p-3">
                  <CardTitle className="flex items-center gap-2 text-sm text-orange-700 dark:text-orange-300">
                    <User className="w-4 h-4" />
                    بيانات العميل
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* زر إضافة عميل جديد */}
                  <Can action="create" subject="Customer">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        form.setValue("name", customerName || "");
                        form.setValue("phone", customerPhone || "");
                        setIsCustomerDialogOpen(true);
                      }}
                      className="w-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white border-none text-sm h-10"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      إضافة عميل جديد
                    </Button>
                  </Can>

                  {/* بحث واختيار العميل */}
                  <Can action="read" subject="Customer">
                    <div className="space-y-2">
                      <label className="text-xs font-medium dark:text-gray-300">
                        البحث في قاعدة العملاء
                      </label>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="relative">
                              <User className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500 w-4 h-4" />
                              <SelectComponent
                                options={customerOptions}
                                value={
                                  customerId && customerName
                                    ? customerOptions.find(
                                        (option) => option.value === customerId
                                      ) || null
                                    : null
                                }
                                onChange={handleCustomerSelect}
                                onInputChange={handleCustomerInputChange}
                                inputValue={customerName}
                                placeholder="ابحث عن عميل أو أدخل اسم جديد..."
                                isClearable
                                isLoading={isCustomerSearchLoading}
                                noOptionsMessage={() => "لا توجد نتائج"}
                                className="text-right"
                                classNamePrefix="select"
                                styles={{
                                  control: (base) => ({
                                    ...base,
                                    borderRadius: "0.5rem",
                                    borderColor: "#e5e7eb",
                                    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)",
                                    "&:hover": { borderColor: "#f97316" },
                                    minHeight: "2.5rem",
                                    padding: "0.25rem",
                                    backgroundColor: "rgb(255 255 255 / 0.7)",
                                    fontSize: "0.875rem",
                                    color: "#1f2937",
                                    ".dark &": {
                                      backgroundColor: "#1e293b",
                                      borderColor: "#334155",
                                      color: "#f8fafc",
                                    },
                                  }),
                                  option: (base, { isFocused, isSelected }) => ({
                                    ...base,
                                    backgroundColor: isSelected
                                      ? "#f97316"
                                      : isFocused
                                      ? "#ffedd5"
                                      : "#ffffff",
                                    color: isSelected ? "#ffffff" : "#1f2937",
                                    textAlign: "right",
                                    padding: "0.5rem 0.75rem",
                                    cursor: "pointer",
                                    fontSize: "0.875rem",
                                    ".dark &": {
                                      backgroundColor: isSelected
                                        ? "#f97316"
                                        : isFocused
                                        ? "#c2410c"
                                        : "#1e293b",
                                      color: isSelected ? "#ffffff" : "#f8fafc",
                                    },
                                  }),
                                  menu: (base) => ({
                                    ...base,
                                    zIndex: 9999,
                                    borderRadius: "0.5rem",
                                    boxShadow: "0 4px 8px rgba(0, 0, 0, 0.1)",
                                    backgroundColor: "#fff",
                                    ".dark &": {
                                      backgroundColor: "#1e293b",
                                      borderColor: "#334155",
                                    },
                                  }),
                                  singleValue: (base) => ({
                                    ...base,
                                    color: "#1f2937",
                                    fontSize: "0.875rem",
                                    ".dark &": {
                                      color: "#f8fafc",
                                    },
                                  }),
                                  input: (base) => ({
                                    ...base,
                                    textAlign: "right",
                                    color: "#1f2937",
                                    fontSize: "0.875rem",
                                    ".dark &": {
                                      color: "#f8fafc",
                                    },
                                  }),
                                  placeholder: (base) => ({
                                    ...base,
                                    color: "#9ca3af",
                                    fontSize: "0.875rem",
                                  }),
                                }}
                                formatOptionLabel={(option) => (
                                  <div className="flex items-center justify-between">
                                    <span className="truncate">{option.label}</span>
                                  </div>
                                )}
                              />
                            </div>
                          </TooltipTrigger>
                          <TooltipContent className="dark:bg-slate-800 dark:border-slate-700 dark:text-gray-200">
                            <p>ابحث في العملاء أو أدخل اسم عميل جديد</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                  </Can>

                  {/* عرض بيانات العميل المحدد */}
                  <div className="flex items-center gap-2 p-2 bg-white/70 dark:bg-slate-600/50 rounded-lg border border-orange-100 dark:border-slate-500">
                    <User className="w-4 h-4 text-orange-500 dark:text-orange-400" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium dark:text-gray-300 text-sm truncate">
                        {customerName || "عميل سريع"}
                      </p>
                      {customerPhone && (
                        <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                          {customerPhone}
                        </p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </CardContent>
      </Card>

      {/* نموذج إضافة عميل جديد */}
      <Dialog
        open={isCustomerDialogOpen}
        onOpenChange={setIsCustomerDialogOpen}
      >
        <DialogContent
          className="max-w-sm dark:bg-slate-800 dark:border-slate-700"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle className="dark:text-gray-200 flex items-center gap-2">
              <User className="w-5 h-5" />
              إضافة عميل جديد
            </DialogTitle>
            <DialogDescription>
              أدخل بيانات العميل لإضافته إلى قاعدة البيانات
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(handleCustomerSubmit)}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="dark:text-gray-300">
                      الاسم الكامل *
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        className="dark:bg-slate-700 dark:border-slate-600 dark:text-gray-200"
                        placeholder="أدخل اسم العميل"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="dark:text-gray-300">
                      رقم الجوال
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        className="dark:bg-slate-700 dark:border-slate-600 dark:text-gray-200"
                        placeholder="01xxxxxxxxx"
                        onChange={(e) => {
                          field.onChange(e);
                          setCustomerPhone(e.target.value);
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end gap-2 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setIsCustomerDialogOpen(false);
                    form.reset({ name: "", phone: "" });
                  }}
                  className="dark:border-slate-600 dark:text-gray-200 dark:hover:bg-slate-700"
                >
                  إلغاء
                </Button>
                <Button
                  type="submit"
                  disabled={isLoading}
                  className="bg-green-600 hover:bg-green-700 dark:bg-green-700 dark:hover:bg-green-600 dark:text-gray-200"
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2">
                      <Spinner className="animate-spin h-4 w-4" />
                      جاري الحفظ...
                    </div>
                  ) : (
                    "إضافة العميل"
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default Cart;