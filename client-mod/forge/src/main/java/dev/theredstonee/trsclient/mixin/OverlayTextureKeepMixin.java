//? if >=26.4 {
/*package dev.theredstonee.trsclient.mixin;

import com.mojang.renderpearl.api.textures.GpuTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

// Vanilla schliesst die Textur nach dem Befuellen; die Treffer-Farbe braucht sie beschreibbar.
@Mixin(OverlayTexture.class)
public abstract class OverlayTextureKeepMixin {
	@Redirect(method = "<init>",
			at = @At(value = "INVOKE", target = "Lcom/mojang/renderpearl/api/textures/GpuTexture;close()V"), require = 1)
	private void trsclient$keepTexture(GpuTexture texture) {
	}
}
*///?}
