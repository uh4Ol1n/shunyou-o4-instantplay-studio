// Copyright (c) 2026 瞬游工坊. All rights reserved.
// Licensed strictly for 2026 O4 competition evaluation & verification (see LICENSE).

package com.o4.ootd.controller;

import com.o4.ootd.model.CartModels.CartCheckoutRequest;
import com.o4.ootd.model.CartModels.CartCheckoutResponse;
import com.o4.ootd.model.CartModels.CartItem;
import com.o4.ootd.model.CartModels.CartItemsResponse;
import com.o4.ootd.model.CommunityApiException;
import com.o4.ootd.service.CartService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

/**
 * 购物车接口控制器（列表、自定义单品导入裁剪、模拟结算，统一扁平 JSON）。
 */
@RestController
@RequestMapping("/api/cart")
public class CartController {

    private final CartService cartService;

    public CartController(CartService cartService) {
        this.cartService = cartService;
    }

    @GetMapping("/items")
    public ResponseEntity<CartItemsResponse> listItems(
            @RequestParam(value = "gender", required = false) String gender) {
        return ResponseEntity.ok(cartService.listCartItems(gender));
    }

    @PostMapping(value = "/items", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<CartItem> addItem(
            @RequestBody(required = false) Map<String, Object> body) {
        if (body == null) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "请求体不能为空");
        }
        Object rawItemId = body.get("itemId");
        if (!(rawItemId instanceof String itemId) || itemId.isBlank()) {
            throw new CommunityApiException(HttpStatus.BAD_REQUEST, "INVALID_PARAM", "itemId 不能为空");
        }
        return ResponseEntity.ok(cartService.addCartItem(itemId));
    }

    @DeleteMapping("/items/{itemId}")
    public ResponseEntity<CartItemsResponse> deleteItem(
            @PathVariable("itemId") String itemId) {
        return ResponseEntity.ok(cartService.removeCartItem(itemId));
    }

    @PostMapping(value = "/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<CartItem> importItem(
            @RequestPart(value = "file", required = false) MultipartFile file,
            @RequestParam(value = "nameZh", required = false) String nameZh,
            @RequestParam(value = "gender", required = false) String gender,
            @RequestParam(value = "slot", required = false) String slot,
            @RequestParam(value = "priceUsd", required = false) String priceUsd,
            @RequestParam(value = "origPriceUsd", required = false) String origPriceUsd,
            @RequestParam(value = "colorHex", required = false) String colorHex) {
        return ResponseEntity.ok(cartService.importItem(file, nameZh, gender, slot, colorHex, origPriceUsd, priceUsd));
    }

    @PostMapping(value = "/checkout-mock", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<CartCheckoutResponse> checkoutMock(
            @RequestBody(required = false) CartCheckoutRequest request) {
        return ResponseEntity.ok(cartService.checkout(request));
    }
}
