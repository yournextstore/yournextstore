"use client";

import { Loader2, ShoppingBag } from "lucide-react";
import { type MouseEvent, useEffect, useState } from "react";
import { useCart } from "@/app/cart/cart-context";
import { CartItem } from "@/app/cart/cart-item";
import { checkoutAfterWrite, itemKey } from "@/app/cart/cart-math";
import { cartDiscountOf } from "@/app/cart/discount-code";
import { DiscountCodeField } from "@/app/cart/discount-code-field";
import { useStoreConfig } from "@/components/store-config-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

// A click on a checkout link while a cart write is in flight waits for all writes to succeed:
// loading /checkout before the server has the item would show an empty cart. The links stay
// clickable meanwhile; only the clicked one shows the wait.
function useCheckoutAfterWrite(isMutating: boolean, itemCount: number, failedWrites: number) {
	const [pending, setPending] = useState<{ link: string; href: string; failedWrites: number } | null>(null);

	useEffect(() => {
		if (!pending) return;
		const decision = checkoutAfterWrite(pending, { isMutating, itemCount, failedWrites });
		if (decision === "leave") {
			window.location.assign(pending.href);
		} else if (decision === "cancel") {
			setPending(null);
		}
	}, [isMutating, pending, itemCount, failedWrites]);

	useEffect(() => {
		// Back from checkout restores this page from bfcache with the wait still showing.
		const onPageShow = (event: PageTransitionEvent) => {
			if (event.persisted) {
				setPending(null);
			}
		};
		window.addEventListener("pageshow", onPageShow);
		return () => window.removeEventListener("pageshow", onPageShow);
	}, []);

	return {
		waiting: (link: string) => pending?.link === link,
		onClick: (link: string) => (event: MouseEvent<HTMLAnchorElement>) => {
			if (isMutating) {
				event.preventDefault();
				setPending({ link, href: event.currentTarget.href, failedWrites });
			}
		},
	};
}

export function CartSidebar() {
	const { currency, locale, language, taxBehavior } = useStoreConfig();
	const { cart, isOpen, closeCart, items, itemCount, subtotal, isMutating, failedWrites } = useCart();
	const discount = cartDiscountOf(cart, taxBehavior);
	const checkout = useCheckoutAfterWrite(isMutating, itemCount, failedWrites);

	// `?lang=` tells the platform which language version the shopper is leaving from, so the hosted
	// checkout and everything after it (order, emails) speak it even for a cart made before the
	// language was recorded.
	const checkoutUrl = language ? `/checkout?lang=${encodeURIComponent(language)}` : "/checkout";

	return (
		<Sheet open={isOpen} onOpenChange={(open) => !open && closeCart()}>
			{/* Marks the open cart for the platform's tracking, which reports it as a cart view. */}
			<SheetContent
				data-yns-view="cart"
				className="flex flex-col overflow-y-auto data-[side=right]:h-dvh data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
			>
				<SheetHeader className="border-b border-border pb-4">
					<SheetTitle className="flex items-center gap-2">
						Your Cart
						{itemCount > 0 && (
							<span className="text-sm font-normal text-muted-foreground">({itemCount} items)</span>
						)}
					</SheetTitle>
					<SheetDescription className="sr-only">
						Review items in your cart and proceed to checkout.
					</SheetDescription>
				</SheetHeader>

				{items.length === 0 ? (
					<div className="flex-1 flex flex-col items-center justify-center gap-4 py-12">
						<div className="flex h-20 w-20 items-center justify-center rounded-full bg-secondary">
							<ShoppingBag className="h-10 w-10 text-muted-foreground" />
						</div>
						<div className="text-center">
							<p className="text-lg font-medium">Your cart is empty</p>
							<p className="text-sm text-muted-foreground mt-1">Add some products to get started</p>
						</div>
						<Button variant="outline" onClick={closeCart}>
							Continue Shopping
						</Button>
					</div>
				) : (
					<>
						{/* The item list takes the space left by the header and footer and scrolls on its own,
						    so Checkout stays on screen however many items there are. A flex item won't shrink
						    below its content by default (`min-height: auto`), which pushed the footer off the
						    drawer; `min-h-40` replaces that floor with one item's height, and on a viewport too
						    short even for that the drawer itself scrolls (`overflow-y-auto` above). */}
						<ScrollArea className="min-h-40 flex-1 px-4">
							<div className="divide-y divide-border">
								{items.map((item) => (
									<CartItem key={itemKey(item)} item={item} />
								))}
							</div>
						</ScrollArea>

						<SheetFooter className="shrink-0 border-t border-border pt-4 mt-auto">
							<div className="w-full space-y-4">
								<DiscountCodeField />
								{discount ? (
									<div className="space-y-1">
										<div className="flex items-center justify-between text-sm text-muted-foreground">
											<span>Subtotal</span>
											<span>{formatMoney({ amount: subtotal, currency, locale })}</span>
										</div>
										<div className="flex items-center justify-between gap-3 text-sm font-medium text-green-700">
											<span>Discount</span>
											<span className="tabular-nums">
												−{formatMoney({ amount: discount, currency, locale })}
											</span>
										</div>
									</div>
								) : null}
								<div className="flex items-center justify-between text-base">
									<span className="font-medium">{discount ? "Total" : "Subtotal"}</span>
									<span className="font-semibold">
										{formatMoney({ amount: subtotal - (discount ?? 0n), currency, locale })}
									</span>
								</div>
								{/* Tax is already inside the shown subtotal on an inclusive store — promising to
								    "calculate taxes at checkout" there would read as an extra charge to come. */}
								<p className="text-xs text-muted-foreground">
									{taxBehavior === "inclusive"
										? "Shipping calculated at checkout"
										: "Shipping and taxes calculated at checkout"}
								</p>
								{/* Keep this a plain <a>, never <Link>/router.push: /checkout is proxied to a
								    different Next.js zone (yns.store). A soft RSC nav 500s the cross-zone request.
								    A click during a cart write waits for it (useCheckoutAfterWrite). */}
								<a
									href={checkoutUrl}
									aria-busy={checkout.waiting("checkout") || undefined}
									onClick={checkout.onClick("checkout")}
									className={cn(buttonVariants(), "w-full h-12 text-base font-medium")}
								>
									{checkout.waiting("checkout") ? (
										<>
											<Loader2 className="h-4 w-4 animate-spin" />
											Updating…
										</>
									) : (
										"Checkout"
									)}
								</a>
								<button
									type="button"
									onClick={closeCart}
									className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
								>
									Continue Shopping
								</button>
							</div>
						</SheetFooter>
					</>
				)}
			</SheetContent>
		</Sheet>
	);
}
