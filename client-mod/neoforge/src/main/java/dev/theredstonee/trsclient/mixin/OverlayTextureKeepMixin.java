//? if >=26.4 {
/*package dev.theredstonee.trsclient.mixin;

import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.renderpearl.api.textures.GpuTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

// Vanilla schliesst die Textur nach dem Befuellen; die Treffer-Farbe braucht sie beschreibbar.
@Mixin(OverlayTexture.class)
public abstract class OverlayTextureKeepMixin {
	@WrapOperation(method = "<init>",
			at = @At(value = "INVOKE", target = "Lcom/mojang/renderpearl/api/textures/GpuTexture;close()V"), require = 1)
	private void trsclient$keepTexture(GpuTexture texture, Operation<Void> original) {
	}
}
*///?}
