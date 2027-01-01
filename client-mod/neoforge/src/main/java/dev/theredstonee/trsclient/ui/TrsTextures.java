//? if >=26.4 {
/*package dev.theredstonee.trsclient.ui;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.GpuFormat;
import com.mojang.renderpearl.api.device.GpuDevice;
import com.mojang.renderpearl.api.textures.FilterMode;
import com.mojang.renderpearl.api.textures.GpuSampler;
import com.mojang.renderpearl.api.textures.GpuTexture;
import com.mojang.renderpearl.api.textures.GpuTextureView;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.ExternalTextureProvider;
import net.minecraft.client.renderer.texture.TextureResources;
import net.minecraft.resources.Identifier;

import java.util.HashMap;
import java.util.Map;

public final class TrsTextures {
	private static final Map<Identifier, TextureResources> OWNED = new HashMap<>();

	private TrsTextures() {
	}

	public static TextureResources create(String label, NativeImage[] levels, boolean linear) {
		int width = levels[0].getWidth();
		int height = levels[0].getHeight();
		boolean mipmapped = levels.length > 1;
		GpuDevice device = RenderSystem.getDevice();
		GpuTexture texture = device.createTexture(() -> label,
				GpuTexture.USAGE_COPY_DST | GpuTexture.USAGE_TEXTURE_BINDING,
				GpuFormat.RGBA8_UNORM, width, height, 1, levels.length);
		GpuTextureView view = device.createTextureView(texture);
		GpuSampler sampler = RenderSystem.getSamplerCache()
				.getRepeat(linear ? FilterMode.LINEAR : FilterMode.NEAREST, mipmapped);
		var encoder = device.createCommandEncoder();
		for (int l = 0; l < levels.length; l++) levels[l].writeToGpuTexture(encoder, texture, l, 0, 0, 0);
		return new TextureResources(texture, view, sampler);
	}

	public static TextureResources sharp(String label, NativeImage image) {
		return create(label, new NativeImage[] {image}, false);
	}

	public static void register(Identifier id, TextureResources resources) {
		Minecraft mc = Minecraft.getInstance();
		TextureResources old = OWNED.put(id, resources);
		mc.getTextureManager().registerProvider(id, new ExternalTextureProvider(resources));
		mc.getTextureManager().getTexture(id);
		if (old != null && old != resources) old.close();
	}

	public static void write(Identifier id, NativeImage image) {
		TextureResources resources = OWNED.get(id);
		if (resources != null) image.writeToGpuTexture(RenderSystem.getDevice().createCommandEncoder(), resources.texture());
	}

	public static void release(Identifier id) {
		Minecraft.getInstance().getTextureManager().release(id);
		TextureResources resources = OWNED.remove(id);
		if (resources != null) resources.close();
	}
}
*///?}
