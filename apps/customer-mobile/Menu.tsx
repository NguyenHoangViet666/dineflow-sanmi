import { useState } from 'react';
import { FlatList, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { menuApi } from './api';
import type { MenuItem, ServiceHours } from './api';
import { Button, Choice, Field, Heading, Loading, Notice, palette, styles, useLoad } from './ui';

function searchable(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/gu, '').replace(/đ/gu, 'd').trim();
}

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

function MenuCard({ item }: { item: MenuItem }) {
  return (
    <View style={local.dish}>
      <Image source={{ uri: menuApi.assetUrl(item.image) }} resizeMode="cover" style={local.dishImage} />
      <View style={local.dishCopy}>
        <Text style={styles.label}>{item.name}</Text>
        <Text style={styles.accent}>{currency.format(item.price)}</Text>
        <Text style={styles.muted}>{item.description}</Text>
        <Text style={item.availability === 'sold-out' ? [styles.muted, styles.errorText] : local.available}>
          {item.availability === 'sold-out' ? 'Tạm hết' : 'Còn món'}
        </Text>
      </View>
    </View>
  );
}

export const initialFilters = { category: 'all', availableOnly: false, query: '' };
export function MenuScreen({ hours, filters, setFilters }: {
  hours?: ServiceHours[]; filters: typeof initialFilters; setFilters: (filters: typeof initialFilters) => void;
}) {
  const menu = useLoad(menuApi.load);
  const { category, availableOnly, query } = filters;
  const [creditsError, setCreditsError] = useState(false);
  const terms = searchable(query).split(/\s+/u).filter(Boolean);
  const items = menu.data?.categories.filter(group => category === 'all' || category === group.id)
    .flatMap(group => group.items).filter(item => {
      if (availableOnly && item.availability !== 'available') return false;
      const haystack = searchable(`${item.name} ${item.keywords} ${item.description}`);
      return terms.every(term => haystack.includes(term));
    }) ?? [];

  return (
    <FlatList keyboardShouldPersistTaps="handled" style={styles.page} contentContainerStyle={styles.content}
      data={items} keyExtractor={item => item.id} renderItem={({ item }) => <MenuCard item={item} />}
      ListHeaderComponent={(
        <View style={styles.stack}>
          <Heading title="Thực đơn SANMI">
            {hours?.length ? hours.map(slot => slot.opens + '–' + slot.closes).join('  ·  ') : 'Vui lòng xem giờ phục vụ ở Trang chủ.'}
          </Heading>
          {menu.error && <><Notice message={menu.error} /><Button label="Tải lại thực đơn" onPress={menu.retry} kind="outline" /></>}
          {!menu.data && !menu.error && <Loading label="Đang tải thực đơn…" />}
          {menu.data && (
            <>
              <Image source={{ uri: menuApi.assetUrl(menu.data.heroImage) }} resizeMode="cover" style={local.cover} />
              <Field label="Tìm món hoặc nguyên liệu" value={query} onChangeText={text => setFilters({ ...filters, query: text })} autoCorrect={false}
                placeholder="Gõ tên món, ví dụ Gà Cung Bảo" testID="menu-search" />
              <View style={styles.row}>
                <Choice label="Tất cả" selected={category === 'all'} onPress={() => setFilters({ ...filters, category: 'all' })} />
                {menu.data.categories.map(group => <Choice key={group.id} label={group.name} selected={category === group.id}
                  onPress={() => setFilters({ ...filters, category: group.id })} />)}
              </View>
              <View style={local.results}>
                <Choice label="Chỉ món còn bán" selected={availableOnly} testID="menu-available"
                  onPress={() => setFilters({ ...filters, availableOnly: !availableOnly })} />
                <Text accessibilityLiveRegion="polite" style={styles.accent}>{items.length} món</Text>
                <Pressable accessibilityRole="button" style={local.creditsLink} onPress={menu.retry} testID="menu-refresh">
                  <Text style={styles.accent}>Làm mới</Text>
                </Pressable>
              </View>
              {!items.length && <>
                <Notice tone="neutral" message="Không tìm thấy món phù hợp. Thử đổi từ khóa hoặc chọn nhóm khác." />
                <Button label="Xóa bộ lọc" kind="outline" onPress={() => {
                  setFilters(initialFilters);
                }} />
              </>}
            </>
          )}
        </View>
      )}
      ListFooterComponent={menu.data ? (
        <View style={styles.stack}>
          <Pressable accessibilityRole="link" style={local.creditsLink} onPress={() => {
            setCreditsError(false);
            void Linking.openURL(menuApi.assetUrl('/home/assets/nguon-anh.html')).catch(() => setCreditsError(true));
          }}>
            <Text style={styles.accent}>Nguồn hình ảnh</Text>
          </Pressable>
          {creditsError && <Notice message="Chưa mở được trang nguồn hình ảnh." />}
        </View>
      ) : undefined}
    />
  );
}

const local = StyleSheet.create({
  cover: { width: '100%', aspectRatio: 3.2, backgroundColor: palette.card, borderRadius: 10 },
  results: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  dish: { flexDirection: 'row', alignItems: 'center', gap: 13, borderWidth: 1, borderRadius: 10,
    borderColor: palette.line, backgroundColor: palette.panel, padding: 10 },
  dishImage: { width: 92, height: 92, borderRadius: 6, backgroundColor: palette.card },
  dishCopy: { flex: 1, gap: 3 },
  available: { fontSize: 13, color: palette.green },
  creditsLink: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
});
